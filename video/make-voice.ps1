# SismoBit video narration with Piper and the same voice as the Nexolux video: US English male "Ryan" (high quality).
# Reuses the Piper copy already downloaded in Desktop\nexolux\video\piper; downloads it only if it is missing.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$voiceDir = Join-Path $dir 'voice'
New-Item -ItemType Directory -Force -Path $voiceDir | Out-Null
$shared = Join-Path $dir '..\..\nexolux\video\piper'
$piperDir = if (Test-Path $shared) { (Resolve-Path $shared).Path } else { Join-Path $dir 'piper' }
New-Item -ItemType Directory -Force -Path $piperDir | Out-Null

$exe = Get-ChildItem $piperDir -Recurse -Filter piper.exe -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $exe) {
  'Downloading Piper (about 20 MB)...'
  $zip = Join-Path $piperDir 'piper.zip'
  Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip' -OutFile $zip
  Expand-Archive -Path $zip -DestinationPath $piperDir -Force
  $exe = Get-ChildItem $piperDir -Recurse -Filter piper.exe | Select-Object -First 1
}
$model = Join-Path $piperDir 'en_US-ryan-high.onnx'
if (-not (Test-Path $model)) {
  'Downloading the Ryan voice (about 60 MB)...'
  $base = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/high'
  Invoke-WebRequest -UseBasicParsing -Uri "$base/en_US-ryan-high.onnx" -OutFile $model
  Invoke-WebRequest -UseBasicParsing -Uri "$base/en_US-ryan-high.onnx.json" -OutFile "$model.json"
}

Get-ChildItem $voiceDir -Filter *.wav -ErrorAction SilentlyContinue | Remove-Item
Get-Content (Join-Path $dir 'narration.txt') | Where-Object { $_ -match '\|' } | ForEach-Object {
  $n, $text = $_ -split '\|', 2
  $text | & $exe.FullName --model $model --length_scale 1.05 --noise_scale 0.75 --noise_w 0.9 --sentence_silence 0.45 --output_file (Join-Path $voiceDir "$n.wav")
  "Recorded scene $n"
}

# Assets the video shows: token logos and the agent's Solana memos, saved next to the voice files.
$assets = Join-Path $dir 'assets'
New-Item -ItemType Directory -Force -Path (Join-Path $assets 'logos') | Out-Null
$data = Get-Content (Join-Path $dir '..\public\data\sismobit.json') -Raw | ConvertFrom-Json
foreach ($s in $data.sectors) {
  foreach ($c in $s.coins) {
    if (-not $c.image) { continue }
    $num = ([regex]::Match($c.image, 'images/(\d+)/')).Groups[1].Value
    $ext = [IO.Path]::GetExtension(([uri]$c.image).AbsolutePath)
    try {
      Invoke-WebRequest -UseBasicParsing -Uri $c.image -OutFile (Join-Path $assets "logos\$num$ext")
      "Logo $($c.symbol)"
    } catch { "Logo $($c.symbol) failed" }
  }
}
$body = '{"jsonrpc":"2.0","id":1,"method":"getSignaturesForAddress","params":["' + $data.agent.address + '",{"limit":1000,"commitment":"confirmed"}]}'
Invoke-WebRequest -UseBasicParsing -Method Post -ContentType 'application/json' -Uri $data.agent.rpc -Body $body -OutFile (Join-Path $assets 'memos.json')
'Saved the Solana memos.'
'Done. You can close this window.'
