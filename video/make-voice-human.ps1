# SismoBit narration with Microsoft neural voices (edge-tts): natural, human-sounding male voices.
# Records the whole narration with Roger, a deep, warm narrator voice.
# Each scene also gets subtitle timings (.srt) so the captions follow the new voice exactly.
$ErrorActionPreference = 'Continue'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$py = Get-Command py -ErrorAction SilentlyContinue
if (-not $py) { $py = Get-Command python -ErrorAction SilentlyContinue }
if (-not $py) { 'Python was not found. Install it from python.org and run this again.'; exit 1 }
& $py.Source -m pip install --quiet --user --upgrade edge-tts

$lines = @('00|SismoBit.') + (Get-Content (Join-Path $dir 'narration.txt') | Where-Object { $_ -match '\|' })
$voices = @(
  @{ name = 'roger'; voice = 'en-US-RogerNeural'; pitch = '+0Hz'; rate = '+10%' }
)
foreach ($v in $voices) {
  $out = Join-Path $dir "voice-$($v.name)"
  New-Item -ItemType Directory -Force -Path $out | Out-Null
  foreach ($l in $lines) {
    $n, $text = $l -split '\|', 2
    # The Piper spellings were only there to fix Piper's pronunciation.
    $text = $text -replace 'Sizmo Bit', 'SismoBit' -replace 'Coin Gecko', 'CoinGecko' -replace '\bmeems\b', 'memes' -replace '\bmeem\b', 'meme'
    & $py.Source -m edge_tts --voice $v.voice "--rate=$($v.rate)" "--pitch=$($v.pitch)" --text $text --write-media (Join-Path $out "$n.mp3") --write-subtitles (Join-Path $out "$n.srt")
    "$($v.name): scene $n"
  }
}
'Done. Tell Claude the Roger narration is ready.'
