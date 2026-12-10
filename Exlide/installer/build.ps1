# Builds release\Exlide-Setup-<version>.exe (run: npm run installer).
#   1. single-file web build with the release settings below
#   2. exlide.ico cut from the logo
#   3. packs the build + installer scripts with IExpress (part of Windows, no
#      extra tools). The .exe unpacks to a temp folder and runs setup.cmd.
$ErrorActionPreference = 'Stop'
$app = Split-Path $PSScriptRoot
$version = (Get-Content (Join-Path $app 'package.json') -Raw | ConvertFrom-Json).version
$release = Join-Path $app 'release'
$stage = Join-Path $release 'stage'
$target = Join-Path $release "Exlide-Setup-$version.exe"

# 1. Web build. Release defaults: local Ollama with qwen3:8b, thinking off (fits an 8 GB
# laptop GPU such as the RTX 5050), "Normal" update speed, debug log off.
# Process env vars take priority over .env in Vite, so a dev .env cannot leak in.
$env:STT_PROVIDER = 'webspeech'
$env:STT_LANG = 'en-US'
$env:LLM_PROVIDER = 'ollama'
$env:LLM_MODEL = 'qwen3:8b'
$env:OLLAMA_URL = 'http://127.0.0.1:11434'
$env:DIRECTOR_INTERVAL_MS = '6000'
$env:DEBUG = 'false'
Push-Location $app
try {
  & npm run build:single
  if ($LASTEXITCODE -ne 0) { throw 'web build failed' }
} finally {
  Pop-Location
}

Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $stage | Out-Null
Copy-Item (Join-Path $app 'dist-single\index.html') $stage
Copy-Item (Join-Path $app 'public\favicon.png') $stage
Set-Content -Path (Join-Path $stage 'VERSION') -Value $version -Encoding ASCII -NoNewline
foreach ($name in 'install.ps1', 'uninstall.ps1', 'exlide.ps1', 'open-browser.ps1', 'server.ps1') {
  Copy-Item (Join-Path $PSScriptRoot $name) $stage
}
foreach ($name in 'setup.cmd', 'exlide.cmd') {
  # cmd.exe wants CRLF line endings
  $text = (Get-Content (Join-Path $PSScriptRoot $name) -Raw) -replace "`r?`n", "`r`n"
  [System.IO.File]::WriteAllText((Join-Path $stage $name), $text, [System.Text.Encoding]::ASCII)
}

# 2. Icon: the logo mark (without the wordmark) as a 256 px PNG inside an .ico.
Add-Type -AssemblyName System.Drawing
$logo = [System.Drawing.Image]::FromFile((Join-Path $app 'src\assets\exlide-logo.png'))
$bitmap = New-Object System.Drawing.Bitmap 256, 256
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$graphics.DrawImage($logo, (New-Object System.Drawing.Rectangle 0, 0, 256, 256), (New-Object System.Drawing.Rectangle 218, 133, 380, 380), [System.Drawing.GraphicsUnit]::Pixel)
$png = New-Object System.IO.MemoryStream
$bitmap.Save($png, [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose(); $bitmap.Dispose(); $logo.Dispose()
$bytes = $png.ToArray()
$ico = New-Object System.IO.MemoryStream
$writer = New-Object System.IO.BinaryWriter $ico
$writer.Write([UInt16]0); $writer.Write([UInt16]1); $writer.Write([UInt16]1)       # header: icon, 1 image
$writer.Write([Byte]0); $writer.Write([Byte]0); $writer.Write([Byte]0); $writer.Write([Byte]0) # 256x256
$writer.Write([UInt16]1); $writer.Write([UInt16]32)                                 # planes, bits per pixel
$writer.Write([UInt32]$bytes.Length); $writer.Write([UInt32]22)                      # size, offset
$writer.Write($bytes)
[System.IO.File]::WriteAllBytes((Join-Path $stage 'exlide.ico'), $ico.ToArray())

# 3. IExpress package.
$files = Get-ChildItem -File $stage | Sort-Object Name
$fileStrings = for ($i = 0; $i -lt $files.Count; $i++) { "FILE$i=`"$($files[$i].Name)`"" }
$fileList = for ($i = 0; $i -lt $files.Count; $i++) { "%FILE$i%=" }
$sed = @"
[Version]
Class=IEXPRESS
SEDVersion=3
[Options]
PackagePurpose=InstallApp
ShowInstallProgramWindow=0
HideExtractAnimation=1
UseLongFileName=1
InsideCompressed=0
CAB_FixedSize=0
CAB_ResvCodeSigning=0
RebootMode=N
InstallPrompt=%InstallPrompt%
DisplayLicense=%DisplayLicense%
FinishMessage=%FinishMessage%
TargetName=%TargetName%
FriendlyName=%FriendlyName%
AppLaunched=%AppLaunched%
PostInstallCmd=%PostInstallCmd%
AdminQuietInstCmd=%AdminQuietInstCmd%
UserQuietInstCmd=%UserQuietInstCmd%
SourceFiles=SourceFiles
[Strings]
InstallPrompt=
DisplayLicense=
FinishMessage=
TargetName=$target
FriendlyName=Exlide $version setup
AppLaunched=cmd.exe /c setup.cmd
PostInstallCmd=<None>
AdminQuietInstCmd=
UserQuietInstCmd=
$($fileStrings -join "`r`n")
[SourceFiles]
SourceFiles0=$stage\
[SourceFiles0]
$($fileList -join "`r`n")
"@
$sedPath = Join-Path $release 'exlide.sed'
[System.IO.File]::WriteAllText($sedPath, $sed, [System.Text.Encoding]::ASCII)
Remove-Item $target -ErrorAction SilentlyContinue
# IExpress fails on a quoted SED path (exit 1, no message), so it is passed bare.
if ($sedPath -match '\s') { throw "IExpress cannot build from a path with spaces: $sedPath" }
$iexpress = Start-Process -FilePath (Join-Path $env:WINDIR 'System32\iexpress.exe') -ArgumentList '/N', '/Q', $sedPath -Wait -PassThru
if ($iexpress.ExitCode -ne 0 -or -not (Test-Path $target)) { throw "IExpress failed (exit $($iexpress.ExitCode))" }
$size = [Math]::Round((Get-Item $target).Length / 1MB, 2)
Write-Host "Built $target ($size MB)"
