# SismoBit video: downloads the token logos and the agent's Solana memos that the video shows.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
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
