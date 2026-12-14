# Records the same sentence with several male English voices, so you can pick the most natural one.
# Piper voices run offline (same engine as Norman). Microsoft neural voices use the edge-tts tool if Python is installed.
$ErrorActionPreference = 'Continue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$out = Join-Path $dir 'samples'
New-Item -ItemType Directory -Force -Path $out | Out-Null
$shared = Join-Path $dir '..\..\nexolux\video\piper'
$piperDir = (Resolve-Path $shared).Path
$exe = Get-ChildItem $piperDir -Recurse -Filter piper.exe | Select-Object -First 1
$text = "Here is a real case. On October thirty-first, the meme basket's shape score was three. By November ninth, it had climbed to sixty-eight. The shape moved. But the alarm did not ring. We show that too."

$voices = @(
  @{ name = 'norman'; path = 'norman/medium'; file = 'en_US-norman-medium' },
  @{ name = 'hfc_male'; path = 'hfc_male/medium'; file = 'en_US-hfc_male-medium' },
  @{ name = 'bryce'; path = 'bryce/medium'; file = 'en_US-bryce-medium' },
  @{ name = 'john'; path = 'john/medium'; file = 'en_US-john-medium' },
  @{ name = 'ryan'; path = 'ryan/high'; file = 'en_US-ryan-high' }
)
foreach ($v in $voices) {
  $model = Join-Path $piperDir "$($v.file).onnx"
  if (-not (Test-Path $model)) {
    "Downloading $($v.name) (about 60 MB)..."
    $base = "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/$($v.path)"
    try {
      Invoke-WebRequest -UseBasicParsing -Uri "$base/$($v.file).onnx" -OutFile $model
      Invoke-WebRequest -UseBasicParsing -Uri "$base/$($v.file).onnx.json" -OutFile "$model.json"
    } catch { "Could not download $($v.name)"; continue }
  }
  $text | & $exe.FullName --model $model --length_scale 1.05 --noise_scale 0.7 --noise_w 0.85 --sentence_silence 0.4 --output_file (Join-Path $out "piper-$($v.name).wav")
  "Recorded piper-$($v.name)"
}

$py = Get-Command py -ErrorAction SilentlyContinue
if (-not $py) { $py = Get-Command python -ErrorAction SilentlyContinue }
if ($py) {
  & $py.Source -m pip install --quiet --user edge-tts
  foreach ($v in @('en-US-AndrewMultilingualNeural', 'en-US-BrianMultilingualNeural', 'en-US-ChristopherNeural', 'en-US-GuyNeural')) {
    & $py.Source -m edge_tts --voice $v --rate=-5% --text $text --write-media (Join-Path $out "edge-$v.mp3")
    "Recorded edge-$v"
  }
} else {
  'Python is not installed, so the Microsoft neural voices were skipped.'
}
'Done. Open the samples folder and listen.'
Start-Process $out
