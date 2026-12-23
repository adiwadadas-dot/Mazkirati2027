# Generates PWA icons from the same design as the Android launcher icon
# (open notebook + orange check mark). Usage:
#   powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'Stop'
$outDir = Join-Path $PSScriptRoot '..\icons'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$outDir = (Resolve-Path $outDir).Path

function New-RoundedRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $p.AddArc($x, $y, $d, $d, 180, 90)
    $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $p.CloseFigure()
    return $p
}

function Draw-Icon {
    param(
        [string]$Path,
        [int]$Size,
        [double]$Scale = 1.0,
        [bool]$Rounded = $true,
        [double]$CornerRatio = 0.225
    )
    $ss = 4
    $big = $Size * $ss
    $bmp = New-Object System.Drawing.Bitmap $big, $big
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)
    # Draw in 512x512 coordinates, then upscale to supersampled canvas
    $g.ScaleTransform([float]($big / 512.0), [float]($big / 512.0))

    # Background
    if ($Rounded) {
        $bgPath = New-RoundedRectPath 0 0 512 512 (512 * $CornerRatio)
    } else {
        $bgPath = New-Object System.Drawing.Drawing2D.GraphicsPath
        $bgPath.AddRectangle((New-Object System.Drawing.RectangleF 0, 0, 512, 512))
    }
    $rect = New-Object System.Drawing.RectangleF 0, 0, 512, 512
    $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, [System.Drawing.ColorTranslator]::FromHtml('#116046'), [System.Drawing.ColorTranslator]::FromHtml('#0A3325'), 60)
    $g.FillPath($grad, $bgPath)

    # Scale content around centre
    $g.TranslateTransform(256, 256)
    $g.ScaleTransform([float]$Scale, [float]$Scale)
    $g.TranslateTransform(-256, -256)

    # Soft shadow under notebook
    $shadowBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(60, 0, 0, 0))
    $shadow = New-RoundedRectPath 138 190 236 168 26
    $g.FillPath($shadowBrush, $shadow)

    # Right page (white)
    $pageR = New-Object System.Drawing.Drawing2D.GraphicsPath
    $pageR.StartFigure()
    $pageR.AddBezier(262, 180, 292, 172, 338, 170, 370, 176)   # spine-top -> outer-top
    $pageR.AddLine(370, 176, 370, 342)                          # outer edge
    $pageR.AddBezier(370, 342, 338, 338, 292, 340, 262, 350)   # outer-bottom -> spine-bottom
    $pageR.CloseFigure()
    $g.FillPath([System.Drawing.Brushes]::White, $pageR)

    # Left page (slightly warm white)
    $pageL = New-Object System.Drawing.Drawing2D.GraphicsPath
    $pageL.StartFigure()
    $pageL.AddBezier(142, 176, 174, 170, 220, 172, 250, 180)   # outer-top -> spine-top
    $pageL.AddLine(250, 180, 250, 350)                          # spine edge
    $pageL.AddBezier(250, 350, 220, 340, 174, 338, 142, 342)   # spine-bottom -> outer-bottom
    $pageL.CloseFigure()
    $leftBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#F3F8F4'))
    $g.FillPath($leftBrush, $pageL)

    # Faint text lines on pages
    $linePen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(65, 11, 61, 46)), 7
    $linePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $linePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $g.DrawLine($linePen, 172, 216, 226, 209)
    $g.DrawLine($linePen, 288, 209, 342, 216)
    $g.DrawLine($linePen, 172, 316, 204, 313)
    $g.DrawLine($linePen, 310, 313, 342, 316)

    # Spine shadow
    $spinePen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(70, 8, 46, 34)), 6
    $spinePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $spinePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $g.DrawLine($spinePen, 256, 182, 256, 346)

    # Orange check mark
    $checkPen = New-Object System.Drawing.Pen ([System.Drawing.ColorTranslator]::FromHtml('#F59E0B')), 28
    $checkPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $checkPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $checkPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $pts = [System.Drawing.PointF[]]@(
        (New-Object System.Drawing.PointF 188, 262),
        (New-Object System.Drawing.PointF 236, 306),
        (New-Object System.Drawing.PointF 330, 200)
    )
    $g.DrawLines($checkPen, $pts)

    $g.Dispose()

    # Downscale with high quality
    $final = New-Object System.Drawing.Bitmap $Size, $Size
    $g2 = [System.Drawing.Graphics]::FromImage($final)
    $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g2.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g2.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g2.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $g2.Clear([System.Drawing.Color]::Transparent)
    $g2.DrawImage($bmp, (New-Object System.Drawing.Rectangle 0, 0, $Size, $Size), 0, 0, $big, $big, [System.Drawing.GraphicsUnit]::Pixel)
    $g2.Dispose()
    $bmp.Dispose()
    $final.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    $final.Dispose()
    Write-Output ("  {0} ({1}x{1})" -f (Split-Path $Path -Leaf), $Size)
}

Write-Output 'Generating PWA icons...'
Draw-Icon -Path (Join-Path $outDir 'icon-512.png') -Size 512 -Scale 1.0 -Rounded $true
Draw-Icon -Path (Join-Path $outDir 'icon-192.png') -Size 192 -Scale 1.0 -Rounded $true
Draw-Icon -Path (Join-Path $outDir 'icon-maskable-512.png') -Size 512 -Scale 0.9 -Rounded $false
Draw-Icon -Path (Join-Path $outDir 'icon-maskable-192.png') -Size 192 -Scale 0.9 -Rounded $false
Draw-Icon -Path (Join-Path $outDir 'apple-touch-icon.png') -Size 180 -Scale 0.96 -Rounded $false
Draw-Icon -Path (Join-Path $outDir 'favicon-32.png') -Size 32 -Scale 1.0 -Rounded $true
Write-Output 'Done.'
