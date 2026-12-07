# Exlide local web server (installed app only; development uses `npm run dev`).
# Serves the single-file build (index.html + favicon.png) on http://localhost:<port>/
# so the browser treats Exlide as a normal web page: the mic permission is
# remembered and Ollama accepts the localhost origin. Listens on localhost only
# and serves nothing but the files listed in $files.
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

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $response = $context.Response
    try {
      $entry = $files[$context.Request.Url.AbsolutePath]
      if (-not $context.Request.IsLocal) {
        $response.StatusCode = 403 # http.sys owns the port on every address; only this computer may connect
      } elseif ($null -eq $entry -or $context.Request.HttpMethod -ne 'GET') {
        $response.StatusCode = 404
      } else {
        $bytes = [System.IO.File]::ReadAllBytes((Join-Path $Root $entry.Path))
        $response.ContentType = $entry.Type
        $response.Headers.Add('Cache-Control', 'no-cache')
        $response.ContentLength64 = $bytes.Length
        $response.OutputStream.Write($bytes, 0, $bytes.Length)
      }
    } catch {
      $response.StatusCode = 500
    } finally {
      $response.Close()
    }
  }
} finally {
  $listener.Close()
}
