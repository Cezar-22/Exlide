# Exlide local web server (installed app only; development uses `npm run dev`).
# Serves the single-file build (index.html + favicon.png) on http://localhost:<port>/
# so the browser treats Exlide as a normal web page: the mic permission is
# remembered and Ollama accepts the localhost origin. Listens on localhost only
# and serves nothing but the files listed in $files, plus the Groq key proxy.
#
# Groq key proxy (same endpoints and rules as server/groq-proxy.ts for development):
#   GET    /api/groq/status            {"configured":bool,"source":"settings"|null}
#   POST   /api/groq/key               {"key":"gsk_..."}: tested against Groq, then saved
#   DELETE /api/groq/key               forget the saved key
#   POST   /api/groq/chat/completions  forwarded to Groq with the key; limit headers come back
# The key is kept in %LOCALAPPDATA%\Exlide\groq-key.txt and never sent to the page.
# Only the Exlide page itself may use the proxy (same origin, JSON bodies).
param(
  [int]$Port = 5174,
  [string]$Root = $PSScriptRoot
)

$ErrorActionPreference = 'Stop'
$files = @{
  '/'            = @{ Path = 'index.html';  Type = 'text/html; charset=utf-8' }
  '/index.html'  = @{ Path = 'index.html';  Type = 'text/html; charset=utf-8' }
  '/favicon.png' = @{ Path = 'favicon.png'; Type = 'image/png' }
}

$keyFile = Join-Path $env:LOCALAPPDATA 'Exlide\groq-key.txt'
$keyPattern = '^gsk_[A-Za-z0-9]{20,120}$'
# EXLIDE_GROQ_URL is for testing against a local fake Groq only.
$upstream = 'https://api.groq.com/openai/v1'
if ($env:EXLIDE_GROQ_URL -match '^http://127\.0\.0\.1:\d+(/.*)?$') { $upstream = $env:EXLIDE_GROQ_URL.TrimEnd('/') }
$passedHeaders = @(
  'x-ratelimit-limit-requests', 'x-ratelimit-remaining-requests', 'x-ratelimit-reset-requests',
  'x-ratelimit-limit-tokens', 'x-ratelimit-remaining-tokens', 'x-ratelimit-reset-tokens', 'retry-after'
)

# Windows PowerShell 5.1 may not offer TLS 1.2 by default; Groq requires it.
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Net.Http
$http = New-Object System.Net.Http.HttpClient
$http.Timeout = [TimeSpan]::FromSeconds(30)

function Send-Text($Response, [int]$Status, [string]$Body, [hashtable]$Headers = @{}) {
  $Response.StatusCode = $Status
  $Response.ContentType = 'application/json'
  $Response.Headers.Add('Cache-Control', 'no-store')
  foreach ($name in $Headers.Keys) { $Response.Headers.Add($name, $Headers[$name]) }
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($Body)
  $Response.ContentLength64 = $bytes.Length
  $Response.OutputStream.Write($bytes, 0, $bytes.Length)
}

function Read-Key {
  if (-not (Test-Path -LiteralPath $keyFile)) { return $null }
  $key = (Get-Content -LiteralPath $keyFile -Raw).Trim()
  if ($key -match $keyPattern) { return $key }
  return $null
}

function Test-SameOrigin($Request) {
  $hostHeader = $Request.Headers['Host']
  if ($hostHeader -notmatch '^(localhost|127\.0\.0\.1):\d+$') { return $false }
  return $Request.Headers['Origin'] -ceq "http://$hostHeader"
}

function Invoke-Groq([string]$Method, [string]$Path, [string]$Key, [string]$Body) {
  $message = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::new($Method), "$upstream$Path")
  $message.Headers.Add('Authorization', "Bearer $Key")
  if ($Method -eq 'POST') { # not "$null -ne $Body": a [string] parameter turns $null into ''
    $message.Content = New-Object System.Net.Http.StringContent($Body, [System.Text.Encoding]::UTF8, 'application/json')
  }
  return $http.SendAsync($message).GetAwaiter().GetResult()
}

function Invoke-GroqProxy($Request, $Response, [string]$Route) {
  if ($Route -eq 'GET /api/groq/status') {
    $configured = $null -ne (Read-Key)
    $source = if ($configured) { '"settings"' } else { 'null' }
    Send-Text $Response 200 "{`"configured`":$($configured.ToString().ToLower()),`"source`":$source}"
    return
  }
  if ($Route -notin @('POST /api/groq/key', 'DELETE /api/groq/key', 'POST /api/groq/chat/completions')) {
    Send-Text $Response 404 '{"error":"not found"}'; return
  }
  if (-not (Test-SameOrigin $Request)) { Send-Text $Response 403 '{"error":"only the Exlide page may use this"}'; return }
  if ($Request.HttpMethod -eq 'POST' -and "$($Request.ContentType)" -notlike 'application/json*') {
    Send-Text $Response 415 '{"error":"JSON only"}'; return
  }
  if ($Request.ContentLength64 -gt 65536) { Send-Text $Response 413 '{"error":"too large"}'; return }
  $reader = New-Object System.IO.StreamReader($Request.InputStream, [System.Text.Encoding]::UTF8)
  $body = $reader.ReadToEnd()
  if ($body.Length -gt 65536) { Send-Text $Response 413 '{"error":"too large"}'; return }

  if ($Route -eq 'DELETE /api/groq/key') {
    Remove-Item -LiteralPath $keyFile -ErrorAction SilentlyContinue
    Send-Text $Response 200 '{"ok":true}'; return
  }

  if ($Route -eq 'POST /api/groq/key') {
    try { $candidate = "$(($body | ConvertFrom-Json).key)".Trim() } catch { $candidate = '' }
    if ($candidate -notmatch $keyPattern) { Send-Text $Response 400 '{"ok":false,"error":"format"}'; return }
    try {
      $check = Invoke-Groq 'GET' '/models' $candidate $null
      $status = [int]$check.StatusCode
    } catch {
      Send-Text $Response 502 '{"ok":false,"error":"unreachable"}'; return
    }
    if ($status -eq 401 -or $status -eq 403) { Send-Text $Response 400 '{"ok":false,"error":"rejected"}'; return }
    if ($status -ne 200) { Send-Text $Response 502 '{"ok":false,"error":"unreachable"}'; return }
    New-Item -ItemType Directory -Force -Path (Split-Path $keyFile) | Out-Null
    [System.IO.File]::WriteAllText($keyFile, $candidate)
    Send-Text $Response 200 '{"ok":true}'; return
  }

  # POST /api/groq/chat/completions
  $key = Read-Key
  if ($null -eq $key) { Send-Text $Response 401 '{"error":{"message":"No Groq key: add one in Settings."}}'; return }
  try { $null = $body | ConvertFrom-Json } catch { Send-Text $Response 400 '{"error":{"message":"body is not JSON"}}'; return }
  try {
    $reply = Invoke-Groq 'POST' '/chat/completions' $key $body
  } catch {
    Send-Text $Response 502 '{"error":{"message":"Groq unreachable"}}'; return
  }
  $headers = @{}
  foreach ($pair in $reply.Headers) {
    if ($pair.Key.ToLower() -in $passedHeaders) { $headers[$pair.Key.ToLower()] = ($pair.Value -join ',') }
  }
  Send-Text $Response ([int]$reply.StatusCode) ($reply.Content.ReadAsStringAsync().GetAwaiter().GetResult()) $headers
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $request = $context.Request
    $response = $context.Response
    try {
      $path = $request.Url.AbsolutePath
      $entry = $files[$path]
      if (-not $request.IsLocal) {
        $response.StatusCode = 403 # http.sys owns the port on every address; only this computer may connect
      } elseif ($path.StartsWith('/api/groq/')) {
        Invoke-GroqProxy $request $response "$($request.HttpMethod) $path"
      } elseif ($null -eq $entry -or $request.HttpMethod -ne 'GET') {
        $response.StatusCode = 404
      } else {
        $bytes = [System.IO.File]::ReadAllBytes((Join-Path $Root $entry.Path))
        $response.ContentType = $entry.Type
        $response.Headers.Add('Cache-Control', 'no-cache')
        $response.ContentLength64 = $bytes.Length
        $response.OutputStream.Write($bytes, 0, $bytes.Length)
      }
    } catch {
      try { $response.StatusCode = 500 } catch { }
    } finally {
      $response.Close()
    }
  }
} finally {
  $listener.Close()
}
