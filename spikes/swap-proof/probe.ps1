<#
.SYNOPSIS
  One authenticated request to swimcoach-test for the swap proof (localswim #0119).

.DESCRIPTION
  Reads the URL and the Access service token from cli-test.json (contract/cli.md section 5),
  sends one request, saves the response body byte for byte to -Out, and prints one line:
  status, size, SHA-256, and whether the stand-in's Swimcoach-Swap-Proof header was present.
  The secret never appears on a command line or in the output.

  It refuses any URL that is not swimcoach-test's, so production cannot be reached with it.
  Exit 0 for a 2xx answer, 1 for any other answer, 2 when it cannot run.
#>
param(
  [Parameter(Mandatory = $true)][string]$Path,
  [Parameter(Mandatory = $true)][string]$Out,
  [ValidateSet('GET', 'POST')][string]$Method = 'GET',
  [string]$BodyFile,
  [string]$TestNow,
  [string]$Config = (Join-Path $env:USERPROFILE '.secrets\swimcoach\cli-test.json')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http

try {
  $cfg = [System.IO.File]::ReadAllText($Config, [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF) | ConvertFrom-Json
} catch {
  Write-Output "Cannot read the config file ${Config}: $($_.Exception.Message)"
  exit 2
}
foreach ($key in 'url', 'access_client_id', 'access_client_secret') {
  if (-not $cfg.$key) { Write-Output "The config file $Config lacks the key $key."; exit 2 }
}

$base = ([string]$cfg.url).TrimEnd('/')
$hostName = ([System.Uri]$base).Host
if (-not $hostName.StartsWith('swimcoach-test.')) {
  Write-Output "Refused: $base is not swimcoach-test. This probe MUST NOT reach any other Worker."
  exit 2
}

$handler = New-Object System.Net.Http.HttpClientHandler
$handler.AllowAutoRedirect = $false
$client = New-Object System.Net.Http.HttpClient($handler)
$client.Timeout = [System.TimeSpan]::FromSeconds(30)

$request = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::new($Method), "$base$Path")
[void]$request.Headers.TryAddWithoutValidation('CF-Access-Client-Id', [string]$cfg.access_client_id)
[void]$request.Headers.TryAddWithoutValidation('CF-Access-Client-Secret', [string]$cfg.access_client_secret)
if ($TestNow) { [void]$request.Headers.TryAddWithoutValidation('Swimcoach-Test-Now', $TestNow) }
if ($BodyFile) {
  $bytes = [System.IO.File]::ReadAllBytes((Resolve-Path $BodyFile))
  $content = New-Object System.Net.Http.ByteArrayContent(, $bytes)
  $content.Headers.ContentType = [System.Net.Http.Headers.MediaTypeHeaderValue]::Parse('application/json')
  $request.Content = $content
}

try {
  $response = $client.SendAsync($request).GetAwaiter().GetResult()
} catch {
  Write-Output "$Method ${Path}: no answer ($($_.Exception.GetBaseException().Message))"
  exit 1
}

$body = $response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
$outPath = [System.IO.Path]::GetFullPath($Out)
[System.IO.File]::WriteAllBytes($outPath, $body)
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $outPath).Hash.ToLowerInvariant()

$marker = 'absent'
$values = $null
if ($response.Headers.TryGetValues('Swimcoach-Swap-Proof', [ref]$values)) { $marker = ($values -join ', ') }
$status = [int]$response.StatusCode
$line = "$Method ${Path}: $status, $($body.Length) bytes, sha256 $hash, stand-in header $marker"
if ($response.Headers.Location) { $line += ", Location $($response.Headers.Location)" }
Write-Output $line

if ($status -ge 200 -and $status -lt 300) { exit 0 } else { exit 1 }
