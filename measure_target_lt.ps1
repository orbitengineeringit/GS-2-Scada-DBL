Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Image]::FromFile((Join-Path (Get-Location) 'apps/web/public/assets/target_oht_detail.png'))
# LT-01 in target image (1024x573) is around x=580, y=70, w=130, h=90
$rect = New-Object System.Drawing.Rectangle 560, 60, 150, 100
$bmp = New-Object System.Drawing.Bitmap $rect.Width, $rect.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.DrawImage($img, (New-Object System.Drawing.Rectangle 0, 0, $rect.Width, $rect.Height), $rect, [System.Drawing.GraphicsUnit]::Pixel)
$bmp.Save((Join-Path (Get-Location) 'apps/web/public/assets/target_lt01_crop2.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
$img.Dispose()
Write-Host "Saved target_lt01_crop2.png"
