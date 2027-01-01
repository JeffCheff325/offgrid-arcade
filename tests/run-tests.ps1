param(
  [string]$ChromePath = '',
  [int]$Port = 0,
  [switch]$SkipCoverage,
  [int]$TimeoutSec = 900,
  [int]$CdpTimeoutSec = 120
)

$ErrorActionPreference = 'Stop'
$script:overallStopwatch = [System.Diagnostics.Stopwatch]::StartNew()
$script:overallTimeoutSec = [Math]::Max(1, $TimeoutSec)
$script:cdpTimeoutSec = [Math]::Max(1, $CdpTimeoutSec)
$script:overallTimeoutMs = [int64]$script:overallTimeoutSec * 1000
$script:cdpTimeoutMs = [int64]$script:cdpTimeoutSec * 1000
$root = Split-Path -Parent $PSScriptRoot
$artifactDir = Join-Path $PSScriptRoot 'artifacts'
New-Item -ItemType Directory -Force -Path $artifactDir | Out-Null

function Find-Chrome {
  $candidates = New-Object System.Collections.Generic.List[string]
  if ($ChromePath) { $candidates.Add($ChromePath) }
  if ($env:CHROME_PATH) { $candidates.Add($env:CHROME_PATH) }
  $bundled = Join-Path $env:USERPROFILE '.deepai-code\tools\chrome-headless-shell'
  if (Test-Path -LiteralPath $bundled) {
    Get-ChildItem -LiteralPath $bundled -Recurse -File -Filter 'chrome-headless-shell.exe' -ErrorAction SilentlyContinue |
      ForEach-Object { $candidates.Add($_.FullName) }
  }
  $candidates.Add('C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
  $candidates.Add('C:\Program Files\Microsoft\Edge\Application\msedge.exe')
  $candidates.Add('C:\Program Files\Google\Chrome\Application\chrome.exe')
  $candidates.Add('C:\Program Files (x86)\Google\Chrome\Application\chrome.exe')
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
  }
  throw 'No Chromium browser found. Pass -ChromePath or set CHROME_PATH.'
}

function Get-FreePort {
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
  $listener.Start()
  $free = ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
  $listener.Stop()
  return $free
}

$script:cdpId = 0
$script:cdpEvents = New-Object System.Collections.Generic.List[object]

function New-CdpTimeoutCts {
  $remaining = $script:overallTimeoutMs - $script:overallStopwatch.ElapsedMilliseconds
  if ($remaining -le 0) {
    throw ('Overall test timeout of ' + $script:overallTimeoutSec + 's exceeded.')
  }
  $ms = [int][Math]::Min($script:cdpTimeoutMs, $remaining)
  if ($ms -lt 1) { $ms = 1 }
  return [System.Threading.CancellationTokenSource]::new($ms)
}

function Receive-CdpMessage($ws) {
  $buffer = New-Object byte[] 131072
  $stream = [System.IO.MemoryStream]::new()
  try {
    do {
      $segment = [System.ArraySegment[byte]]::new($buffer)
      $cts = New-CdpTimeoutCts
      try {
        $result = $ws.ReceiveAsync($segment, $cts.Token).GetAwaiter().GetResult()
      } catch [System.OperationCanceledException] {
        throw ('Timed out waiting for CDP message (overall limit ' + $script:overallTimeoutSec + 's, per-receive limit ' + $script:cdpTimeoutSec + 's).')
      } finally {
        $cts.Dispose()
      }
      if ($result.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) { throw 'CDP socket closed by browser.' }
      $stream.Write($buffer, 0, $result.Count)
    } while (-not $result.EndOfMessage)
    $text = [System.Text.Encoding]::UTF8.GetString($stream.ToArray())
    return ($text | ConvertFrom-Json)
  } finally {
    $stream.Dispose()
  }
}

function Send-Cdp($ws, [string]$method, $params) {
  if ($null -eq $params) { $params = @{} }
  $script:cdpId += 1
  $id = $script:cdpId
  $payload = @{ id = $id; method = $method; params = $params } | ConvertTo-Json -Depth 30 -Compress
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($payload)
  $segment = [System.ArraySegment[byte]]::new($bytes)
  $sendCts = New-CdpTimeoutCts
  try {
    $ws.SendAsync($segment, [System.Net.WebSockets.WebSocketMessageType]::Text, $true, $sendCts.Token).GetAwaiter().GetResult() | Out-Null
  } catch [System.OperationCanceledException] {
    throw ('Timed out sending CDP ' + $method + ' (overall limit ' + $script:overallTimeoutSec + 's, per-send limit ' + $script:cdpTimeoutSec + 's).')
  } finally {
    $sendCts.Dispose()
  }
  while ($true) {
    $message = Receive-CdpMessage $ws
    if ($message.PSObject.Properties.Name -contains 'id' -and $null -ne $message.id -and [int]$message.id -eq $id) {
      if ($message.PSObject.Properties.Name -contains 'error' -and $message.error) {
        throw ('CDP ' + $method + ' failed: ' + $message.error.message)
      }
      return $message.result
    }
    $script:cdpEvents.Add($message)
  }
}

function Invoke-Js($ws, [string]$expression) {
  $params = @{ expression = $expression; awaitPromise = $true; returnByValue = $true; userGesture = $true }
  $result = Send-Cdp $ws 'Runtime.evaluate' $params
  if ($result.PSObject.Properties.Name -contains 'exceptionDetails' -and $result.exceptionDetails) {
    $detail = $result.exceptionDetails.text
    if ($result.exceptionDetails.PSObject.Properties.Name -contains 'exception' -and $result.exceptionDetails.exception) {
      $desc = $result.exceptionDetails.exception.description
      if ($desc) { $detail = $desc }
    }
    throw ('JavaScript exception: ' + $detail)
  }
  if ($result.PSObject.Properties.Name -contains 'result' -and $result.result.PSObject.Properties.Name -contains 'value') {
    return $result.result.value
  }
  return $null
}

function Wait-Js($ws, [string]$expression, [int]$timeoutMs = 15000) {
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $last = 'no attempt'
  while ($sw.ElapsedMilliseconds -lt $timeoutMs) {
    try {
      if (Invoke-Js $ws ('Boolean(' + $expression + ')')) { return $true }
      $last = 'condition evaluated false'
    } catch {
      if ($script:overallStopwatch.ElapsedMilliseconds -ge $script:overallTimeoutMs) { throw }
      # Execution context can briefly disappear during navigation; retry until timeout.
      $last = $_.Exception.Message
    }
    Start-Sleep -Milliseconds 90
  }
  throw ('Timed out waiting for page condition: ' + $expression + ' (' + $last + ')')
}

function Push-CoverageHeap($hLen, $hCnt, $hEnd, [int]$len, [int]$cnt, [int]$end) {
  $hLen.Add($len)
  $hCnt.Add($cnt)
  $hEnd.Add($end)
  $i = $hLen.Count - 1
  while ($i -gt 0) {
    $p = [int](($i - 1) -shr 1)
    $pl = $hLen[$p]
    $pc = $hCnt[$p]
    if ($pl -lt $len -or ($pl -eq $len -and $pc -le $cnt)) { break }
    $hLen[$i] = $pl
    $hCnt[$i] = $pc
    $hEnd[$i] = $hEnd[$p]
    $i = $p
  }
  $hLen[$i] = $len
  $hCnt[$i] = $cnt
  $hEnd[$i] = $end
}

function Pop-CoverageHeap($hLen, $hCnt, $hEnd) {
  $n = $hLen.Count - 1
  $lastL = $hLen[$n]
  $lastC = $hCnt[$n]
  $lastE = $hEnd[$n]
  $hLen.RemoveAt($n)
  $hCnt.RemoveAt($n)
  $hEnd.RemoveAt($n)
  if ($n -gt 0) {
    $i = 0
    while ($true) {
      $left = 2 * $i + 1
      if ($left -ge $n) { break }
      $right = $left + 1
      $m = $left
      if ($right -lt $n -and ($hLen[$right] -lt $hLen[$left] -or ($hLen[$right] -eq $hLen[$left] -and $hCnt[$right] -lt $hCnt[$left]))) { $m = $right }
      if ($hLen[$m] -gt $lastL -or ($hLen[$m] -eq $lastL -and $hCnt[$m] -ge $lastC)) { break }
      $hLen[$i] = $hLen[$m]
      $hCnt[$i] = $hCnt[$m]
      $hEnd[$i] = $hEnd[$m]
      $i = $m
    }
    $hLen[$i] = $lastL
    $hCnt[$i] = $lastC
    $hEnd[$i] = $lastE
  }
}

function Measure-JsCoverage($coverageResult, [string]$projectRoot) {
  $files = @('js/core.js', 'js/catalog.js', 'js/games.js', 'js/app.js')
  $summary = [ordered]@{}
  $totalLines = 0
  $coveredLines = 0
  foreach ($rel in $files) {
    $entries = @($coverageResult | Where-Object { $_.url -and $_.url.EndsWith('/' + $rel) })
    $ranges = New-Object System.Collections.Generic.List[object]
    foreach ($entry in $entries) {
      foreach ($fn in $entry.functions) {
        foreach ($r in $fn.ranges) {
          $start = [int]$r.startOffset
          $end = [int]$r.endOffset
          $ranges.Add([pscustomobject]@{ s = $start; e = $end; c = [int]$r.count; len = $end - $start })
        }
      }
    }
    $fullPath = Join-Path $projectRoot ($rel -replace '/', '\')
    if (-not (Test-Path -LiteralPath $fullPath) -or $ranges.Count -eq 0) {
      $summary[$rel] = [ordered]@{ lines = 0; covered = 0; pct = 0; note = 'no coverage data'; missedSample = @() }
      continue
    }
    # Sort ranges once by start offset; line offsets are processed in ascending order, so a
    # sweep plus a min-heap keyed by (range length, count) yields the exact same best range
    # as scanning every range for every line (O((lines + ranges) log ranges) instead of O(lines x ranges)).
    $sorted = @($ranges | Sort-Object -Property s)
    $hLen = New-Object System.Collections.Generic.List[int]
    $hCnt = New-Object System.Collections.Generic.List[int]
    $hEnd = New-Object System.Collections.Generic.List[int]
    $rangeIdx = 0
    $text = [System.IO.File]::ReadAllText($fullPath, [System.Text.Encoding]::UTF8)
    $pos = 0
    $lineNo = 0
    $exec = 0
    $cov = 0
    $missed = New-Object System.Collections.Generic.List[int]
    while ($pos -le $text.Length) {
      $lineNo += 1
      $nl = $text.IndexOf("`n", $pos)
      if ($nl -lt 0) { $end = $text.Length; $next = $text.Length + 1 } else { $end = $nl; $next = $nl + 1 }
      if ($end -gt $pos -and $text[$end - 1] -eq "`r") { $end -= 1 }
      $line = $text.Substring($pos, $end - $pos)
      $trim = $line.Trim()
      $skip = $false
      if ($trim.Length -eq 0) { $skip = $true }
      elseif ($trim.StartsWith('//') -or $trim.StartsWith('/*') -or $trim.StartsWith('*') -or $trim.StartsWith('*/')) { $skip = $true }
      elseif ($trim -match '^[}\]\)]+;?,?$') { $skip = $true }
      elseif ($trim -eq '});') { $skip = $true }
      else {
        $lead = $line.Length - $line.TrimStart().Length
        $off = $pos + $lead
        while ($rangeIdx -lt $sorted.Count -and $sorted[$rangeIdx].s -le $off) {
          $r = $sorted[$rangeIdx]
          Push-CoverageHeap $hLen $hCnt $hEnd $r.len $r.c $r.e
          $rangeIdx += 1
        }
        while ($hLen.Count -gt 0 -and $hEnd[0] -le $off) {
          Pop-CoverageHeap $hLen $hCnt $hEnd
        }
        $exec += 1
        if ($hLen.Count -gt 0 -and $hCnt[0] -gt 0) { $cov += 1 }
        else { $missed.Add($lineNo) }
      }
      if ($next -gt $text.Length) { break }
      $pos = $next
    }
    $pct = if ($exec -gt 0) { [math]::Round(100 * $cov / $exec, 1) } else { 0 }
    $summary[$rel] = [ordered]@{
      lines = $exec
      covered = $cov
      pct = $pct
      missedSample = @($missed | Select-Object -First 25)
    }
    $totalLines += $exec
    $coveredLines += $cov
  }
  $overall = if ($totalLines -gt 0) { [math]::Round(100 * $coveredLines / $totalLines, 1) } else { 0 }
  return [ordered]@{
    files = $summary
    totalLines = $totalLines
    coveredLines = $coveredLines
    pct = $overall
  }
}

$chrome = Find-Chrome
$browserPort = if ($Port -gt 0) { $Port } else { Get-FreePort }
$profileDir = Join-Path $artifactDir ('profile-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $profileDir | Out-Null
$pageUrl = ([System.Uri]::new((Join-Path $root 'index.html'))).AbsoluteUri
$chromeOut = Join-Path $artifactDir 'chrome-out.txt'
$chromeErr = Join-Path $artifactDir 'chrome-err.txt'
$chromeProc = $null
$ws = $null
$report = [ordered]@{ startedAt = (Get-Date).ToString('o'); chrome = $chrome; tests = $null; persistence = $null; coverage = $null; runtimeErrors = @(); passed = $false; timings = [ordered]@{} }

try {
  $chromeArgs = @(
    '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--allow-file-access-from-files',
    ('--remote-debugging-port=' + $browserPort), '--remote-allow-origins=*',
    ('--user-data-dir=' + $profileDir), '--window-size=1440,1000',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    'about:blank'
  )
  $chromeProc = Start-Process -FilePath $chrome -ArgumentList $chromeArgs -PassThru -WindowStyle Hidden -RedirectStandardOutput $chromeOut -RedirectStandardError $chromeErr

  $targets = $null
  for ($i = 0; $i -lt 120; $i += 1) {
    try {
      $targets = Invoke-RestMethod -Uri ('http://127.0.0.1:' + $browserPort + '/json/list') -TimeoutSec 2
      if ($targets) { break }
    } catch { }
    Start-Sleep -Milliseconds 100
  }
  if (-not $targets) { throw 'Timed out waiting for the browser debugging endpoint.' }
  $page = @($targets | Where-Object { $_.type -eq 'page' })[0]
  if (-not $page) { throw 'No page target available in the browser.' }

  $ws = [System.Net.WebSockets.ClientWebSocket]::new()
  $connectCts = New-CdpTimeoutCts
  try {
    $ws.ConnectAsync([System.Uri]$page.webSocketDebuggerUrl, $connectCts.Token).GetAwaiter().GetResult() | Out-Null
  } catch [System.OperationCanceledException] {
    throw ('Timed out connecting to browser debugging endpoint (overall limit ' + $script:overallTimeoutSec + 's, per-call limit ' + $script:cdpTimeoutSec + 's).')
  } finally {
    $connectCts.Dispose()
  }

  Send-Cdp $ws 'Page.enable' @{} | Out-Null
  Send-Cdp $ws 'Runtime.enable' @{} | Out-Null
  Send-Cdp $ws 'Log.enable' @{} | Out-Null
  Send-Cdp $ws 'Profiler.enable' @{} | Out-Null
  if (-not $SkipCoverage) {
    Send-Cdp $ws 'Profiler.startPreciseCoverage' @{ callCount = $true; detailed = $true } | Out-Null
  }

  Write-Output ('Opening: ' + $pageUrl)
  Send-Cdp $ws 'Page.navigate' @{ url = $pageUrl } | Out-Null
  Wait-Js $ws "document.readyState === 'complete' && document.querySelectorAll('#game-grid .game-card').length === 41" 20000 | Out-Null
  Start-Sleep -Milliseconds 250
  $report.timings.startup = [int]$script:overallStopwatch.ElapsedMilliseconds

  Write-Output 'Running rule assertions and end-to-end browser smoke tests...'
  $phaseSw = [System.Diagnostics.Stopwatch]::StartNew()
  $coreInject = @'
(async () => {
  window.__loadTestScript = (src) => new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => res(true);
    s.onerror = () => rej(new Error('Failed to load ' + src));
    document.head.appendChild(s);
  });
  await window.__loadTestScript('tests/selftest.js');
  const core = window.runCoreTests();
  return { total: core.total, passed: core.passed, failed: core.failed, failures: core.results.filter((r) => !r.pass) };
})()
'@
  $coreResult = Invoke-Js $ws $coreInject
  $report.timings.rules = [int]$phaseSw.ElapsedMilliseconds

  $phaseSw.Restart()
  $e2eInject = @'
(async () => {
  if (!window.__loadTestScript) {
    window.__loadTestScript = (src) => new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => res(true);
      s.onerror = () => rej(new Error('Failed to load ' + src));
      document.head.appendChild(s);
    });
  }
  await window.__loadTestScript('tests/e2e.js');
  return await window.runOffgridE2E();
})()
'@
  $e2eResult = Invoke-Js $ws $e2eInject
  $report.timings.e2e = [int]$phaseSw.ElapsedMilliseconds
  $testResult = [pscustomobject]@{ core = $coreResult; e2e = $e2eResult }
  $report.tests = $testResult

  $report.timings.coverage = 0
  $coverageRaw = $null
  if (-not $SkipCoverage) {
    $phaseSw.Restart()
    $coverageRaw = Send-Cdp $ws 'Profiler.takePreciseCoverage' @{}
    Send-Cdp $ws 'Profiler.stopPreciseCoverage' @{} | Out-Null
    $report.coverage = Measure-JsCoverage $coverageRaw.result $root
    $report.timings.coverage = [int]$phaseSw.ElapsedMilliseconds
  }

  $phaseSw.Restart()
  Write-Output 'Reloading page to verify persistence and deep links...'
  Send-Cdp $ws 'Page.reload' @{} | Out-Null
  Start-Sleep -Milliseconds 250
  Wait-Js $ws "document.readyState === 'complete' && document.querySelectorAll('#game-grid .game-card').length === 41" 20000 | Out-Null
  Start-Sleep -Milliseconds 250
  $artifactJson = ($testResult.e2e.artifacts | ConvertTo-Json -Compress -Depth 10)
  if (-not $artifactJson) { $artifactJson = '{}' }
  $persistInject = @"
(async () => {
  await new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'tests/e2e.js';
    s.onload = () => res(true);
    s.onerror = () => rej(new Error('Failed to load tests/e2e.js'));
    document.head.appendChild(s);
  });
  return await window.runOffgridPersistence($artifactJson);
})()
"@
  $report.persistence = Invoke-Js $ws $persistInject

  # Flush any queued protocol events.
  Invoke-Js $ws '1' | Out-Null
  Start-Sleep -Milliseconds 150
  $report.timings.persistence = [int]$phaseSw.ElapsedMilliseconds

  foreach ($event in $script:cdpEvents) {
    if ($event.method -eq 'Runtime.exceptionThrown') {
      $d = $event.params.exceptionDetails
      $text = $d.text
      if ($d.PSObject.Properties.Name -contains 'exception' -and $d.exception -and $d.exception.description) { $text = $d.exception.description }
      $report.runtimeErrors += ('exception: ' + $text)
    } elseif ($event.method -eq 'Runtime.consoleAPICalled' -and $event.params.type -eq 'error') {
      $parts = @()
      foreach ($arg in $event.params.args) {
        if ($arg.PSObject.Properties.Name -contains 'value' -and $null -ne $arg.value) { $parts += [string]$arg.value }
        elseif ($arg.PSObject.Properties.Name -contains 'description') { $parts += [string]$arg.description }
      }
      $report.runtimeErrors += ('console.error: ' + ($parts -join ' '))
    } elseif ($event.method -eq 'Log.entryAdded' -and $event.params.entry.level -eq 'error') {
      $text = $event.params.entry.text
      if ($text -notmatch 'favicon') { $report.runtimeErrors += ('log: ' + $text) }
    }
  }

  $coreFailed = [int]$testResult.core.failed
  $e2eFailed = [int]$testResult.e2e.failed
  $persistFailed = [int]$report.persistence.failed
  $runtimeFailed = $report.runtimeErrors.Count
  $report.passed = (($coreFailed + $e2eFailed + $persistFailed + $runtimeFailed) -eq 0)
  $report.finishedAt = (Get-Date).ToString('o')
  $report.timings.total = [int]$script:overallStopwatch.ElapsedMilliseconds

  Write-Output ''
  Write-Output ('Rule assertions: ' + $testResult.core.passed + '/' + $testResult.core.total + ' passed')
  Write-Output ('Browser smoke:   ' + $testResult.e2e.passed + '/' + $testResult.e2e.total + ' passed')
  Write-Output ('Persistence:     ' + $report.persistence.passed + '/' + $report.persistence.total + ' passed')
  if ($report.coverage) {
    Write-Output ('JS line coverage: ' + $report.coverage.coveredLines + '/' + $report.coverage.totalLines + ' lines (' + $report.coverage.pct + '%)')
    foreach ($file in $report.coverage.files.Keys) {
      $f = $report.coverage.files[$file]
      Write-Output ('  ' + $file.PadRight(16) + ' ' + $f.covered + '/' + $f.lines + ' (' + $f.pct + '%)')
    }
  }
  $failures = @()
  foreach ($f in @($testResult.core.failures)) { if ($f) { $failures += ('[core] ' + $f.name) } }
  foreach ($f in @($testResult.e2e.results)) { if ($f -and -not $f.pass) { $failures += ('[e2e] ' + $f.name + ' :: ' + $f.detail) } }
  foreach ($f in @($report.persistence.results)) { if ($f -and -not $f.pass) { $failures += ('[persist] ' + $f.name + ' :: ' + $f.detail) } }
  foreach ($e in $report.runtimeErrors) { $failures += ('[runtime] ' + $e) }
  if ($failures.Count -gt 0) {
    Write-Output ''
    Write-Output 'FAILURES:'
    $failures | ForEach-Object { Write-Output (' - ' + $_) }
  } else {
    Write-Output ''
    Write-Output 'ALL CHECKS PASSED'
  }

  $reportPath = Join-Path $artifactDir 'test-report.json'
  $report | ConvertTo-Json -Depth 16 | Set-Content -LiteralPath $reportPath -Encoding UTF8
  Write-Output ('Report: ' + $reportPath)
  if (-not $report.passed) { exit 1 }
} catch {
  Write-Output ('TEST RUNNER ERROR: ' + $_.Exception.Message)
  try {
    if ($ws -and $ws.State -eq [System.Net.WebSockets.WebSocketState]::Open) {
      $state = Invoke-Js $ws 'JSON.stringify({href: location.href, ready: document.readyState, title: document.title, cards: document.querySelectorAll("#game-grid .game-card").length, body: document.body ? document.body.innerText.slice(0,200) : null})'
      Write-Output ('Page state: ' + $state)
    }
  } catch { }
  $report.runtimeErrors += ('runner: ' + $_.Exception.Message)
  $report.timings.total = [int]$script:overallStopwatch.ElapsedMilliseconds
  try { $report | ConvertTo-Json -Depth 16 | Set-Content -LiteralPath (Join-Path $artifactDir 'test-report.json') -Encoding UTF8 } catch { }
  exit 1
} finally {
  try {
    if ($ws -and $ws.State -eq [System.Net.WebSockets.WebSocketState]::Open) {
      $closeCts = [System.Threading.CancellationTokenSource]::new(5000)
      try {
        $ws.CloseAsync([System.Net.WebSockets.WebSocketCloseStatus]::NormalClosure, 'done', $closeCts.Token).GetAwaiter().GetResult() | Out-Null
      } catch [System.OperationCanceledException] {
      } finally {
        $closeCts.Dispose()
      }
    }
  } catch { }
  try { if ($ws) { $ws.Dispose() } } catch { }
  try { if ($chromeProc -and -not $chromeProc.HasExited) { Stop-Process -Id $chromeProc.Id -Force -ErrorAction SilentlyContinue } } catch { }
  Start-Sleep -Milliseconds 150
  try {
    $resolvedProfile = [System.IO.Path]::GetFullPath($profileDir)
    $resolvedArtifacts = [System.IO.Path]::GetFullPath($artifactDir)
    if ($resolvedProfile.StartsWith($resolvedArtifacts, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $resolvedProfile)) {
      Remove-Item -LiteralPath $resolvedProfile -Recurse -Force -ErrorAction SilentlyContinue
    }
  } catch { }
}


