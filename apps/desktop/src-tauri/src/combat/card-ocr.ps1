# Reads the enemy card that Wakfu shows at the top left when you click a fighter.
# The window is captured from outside (PrintWindow, same as the market reader);
# nothing is injected into the game. Depends on market-ocr.ps1 (capture + OCR).
#
# Layout measured at 1920x1080, UI 100 %: the card's "Niv. N" word is the anchor and
# its width gives the scale. Offsets are relative to the top-left of that word.

Add-Type -ReferencedAssemblies System.Drawing @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class CardFilter {
    // Brightest channel above the limit becomes black text, the rest white.
    // Coloured game text (orange resistances, grey stats) all survive.
    public static void Threshold(Bitmap bitmap, int limit) {
        var rect = new Rectangle(0, 0, bitmap.Width, bitmap.Height);
        var data = bitmap.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        try {
            var bytes = new byte[data.Stride * data.Height];
            Marshal.Copy(data.Scan0, bytes, 0, bytes.Length);
            for (int i = 0; i + 3 < bytes.Length; i += 4) {
                int max = Math.Max(bytes[i], Math.Max(bytes[i + 1], bytes[i + 2]));
                byte v = (byte)(max > limit ? 0 : 255);
                bytes[i] = v; bytes[i + 1] = v; bytes[i + 2] = v; bytes[i + 3] = 255;
            }
            Marshal.Copy(bytes, 0, data.Scan0, bytes.Length);
        } finally { bitmap.UnlockBits(data); }
    }
}
'@

function Get-CardScaledCell($source, [int]$x, [int]$y, [int]$w, [int]$h, [int]$zoom, [int]$limit) {
    # Zoomed, then thresholded: game text becomes dark on white for the OCR.
    $cell = New-Object Drawing.Bitmap ([Math]::Max(1, $w * $zoom)), ([Math]::Max(1, $h * $zoom)), ([Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [Drawing.Graphics]::FromImage($cell)
    try {
        $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.DrawImage($source, (New-Object Drawing.Rectangle 0, 0, $cell.Width, $cell.Height),
            (New-Object Drawing.Rectangle $x, $y, $w, $h), [Drawing.GraphicsUnit]::Pixel)
    } finally { $g.Dispose() }
    [CardFilter]::Threshold($cell, $limit)
    # White margin: the OCR reads short text better with room around it.
    $padded = New-Object Drawing.Bitmap ($cell.Width + 60), ($cell.Height + 60)
    $pg = [Drawing.Graphics]::FromImage($padded)
    try { $pg.Clear([Drawing.Color]::White); $pg.DrawImage($cell, 30, 30) } finally { $pg.Dispose(); $cell.Dispose() }
    return $padded
}

function Read-CardText($bitmap) {
    $json = Read-MarketBitmap $bitmap | ConvertFrom-Json
    return (@($json.lines | ForEach-Object { $_.text }) -join ' ').Trim()
}

function Read-EnemyCard($window) {
    $regionW = [int]($window.Width * 0.4)
    $regionH = [int]($window.Height * 0.7)
    $region = $window.Clone((New-Object Drawing.Rectangle 0, 0, $regionW, $regionH), $window.PixelFormat)
    try { $first = Read-MarketBitmap $region | ConvertFrom-Json } finally { $region.Dispose() }

    $lines = @($first.lines)
    $anchor = $null; $anchorLine = -1
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i].text -match '^(Niv|Lvl|Nv|Lv)\.?\s*\d+$') {
            $word = $lines[$i].words[0]
            if (-not $anchor -or $word.y -lt $anchor.y) { $anchor = $word; $anchorLine = $i }
        }
    }
    if (-not $anchor) { throw 'No veo la tarjeta de un luchador. Haz clic en el enemigo en Wakfu para abrirla y vuelve a intentarlo.' }

    $level = [int](($lines[$anchorLine].text -replace '[^0-9]', ''))
    # The name is the next line just below the anchor, starting at the same x.
    $name = ''
    foreach ($line in $lines) {
        $w = $line.words[0]
        if ($w.y -gt $anchor.y + 4 -and $w.y -lt $anchor.y + 4 * $anchor.h -and [Math]::Abs($w.x - $anchor.x) -lt 2 * $anchor.h) {
            $name = $line.text; break
        }
    }

    $s = [double]$anchor.w / 26.0
    $ax = [double]$anchor.x; $ay = [double]$anchor.y
    $cell = {
        param($dx, $dy, $w, $h)
        $x = [int][Math]::Max(0, $ax + $dx * $s); $y = [int][Math]::Max(0, $ay + $dy * $s)
        $w = [int][Math]::Min($w * $s, $window.Width - $x); $h = [int][Math]::Min($h * $s, $window.Height - $y)
        $zoom = [int][Math]::Max(2, [Math]::Round(4 / $s))
        # Dim colours (some resistances) need a lower limit: try again when empty.
        foreach ($limit in 120, 90, 150) {
            $bmp = Get-CardScaledCell $window $x $y $w $h $zoom $limit
            try { $text = Read-CardText $bmp } finally { $bmp.Dispose() }
            if ($text) { return $text }
        }
        return ''
    }
    $result = [ordered]@{
        name = $name
        level = $level
        hp = & $cell -69 88 200 22
        ap = & $cell -69 114 70 22
        mp = & $cell -69 138 70 22
        wp = & $cell -69 162 70 22
        mastery = @(0..3 | ForEach-Object { & $cell -69 (226 + 24 * $_) 70 22 })
        resist = @(0..3 | ForEach-Object { & $cell 31 (226 + 24 * $_) 105 22 })
        scale = [Math]::Round($s, 3)
    }
    return $result | ConvertTo-Json -Depth 4 -Compress
}
