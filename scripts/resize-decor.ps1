Add-Type -AssemblyName System.Drawing

$files = @('study', 'sport', 'night')
$root = Join-Path (Split-Path $PSScriptRoot) 'public\decor'

$encoder = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$params = New-Object System.Drawing.Imaging.EncoderParameters(1)
$params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [int64]80)

foreach ($name in $files) {
  $path = Join-Path $root ($name + '.jpg')
  $img = [System.Drawing.Image]::FromFile($path)
  $size = 480
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.DrawImage($img, 0, 0, $size, $size)
  $g.Dispose()
  $img.Dispose()
  $bmp.Save($path, $encoder, $params)
  $bmp.Dispose()

  $small = New-Object System.Drawing.Bitmap(320, 320)
  $g2 = [System.Drawing.Graphics]::FromImage($small)
  $src = [System.Drawing.Image]::FromFile($path)
  $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g2.DrawImage($src, 0, 0, 320, 320)
  $g2.Dispose()
  $src.Dispose()
  $small.Save((Join-Path $env:TEMP ('prev-' + $name + '.png')), [System.Drawing.Imaging.ImageFormat]::Png)
  $small.Dispose()
}
