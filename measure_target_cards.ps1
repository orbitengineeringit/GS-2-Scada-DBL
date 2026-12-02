Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Image]::FromFile((Join-Path (Get-Location) 'apps/web/public/assets/target_oht_detail.png'))
Write-Host "Target width: $($img.Width), height: $($img.Height)"
# In target image (1024x573):
# Let's crop FT-01, FCV-01, CL-01, LT-01 area
$rect = New-Object System.Drawing.Rectangle 140, 240, 560, 160
$bmp = New-Object System.Drawing.Bitmap $rect.Width, $rect.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.DrawImage($img, (New-Object System.Drawing.Rectangle 0, 0, $rect.Width, $rect.Height), $rect, [System.Drawing.GraphicsUnit]::Pixel)
$bmp.Save((Join-Path (Get-Location) 'apps/web/public/assets/target_instrument_cards_crop.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
$img.Dispose()
Write-Host "Saved target_instrument_cards_crop.png"
