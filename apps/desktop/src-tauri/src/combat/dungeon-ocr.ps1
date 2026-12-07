# Detects Wakfu's dungeon badge at the top right of the window: a yellow tower with a
# pink diamond that carries the stasis level. Captured from outside (PrintWindow, same
# as the market reader); nothing is injected and the mouse is never moved.
# Depends on market-ocr.ps1 (capture + OCR).
#
# Measured at 1920x1080, UI 100 %: the badge sits in the top-right 115x120 px.

Add-Type -ReferencedAssemblies System.Drawing @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class DungeonBadge {
    // Counts the tower's yellow and the diamond's pink, and the diamond's bounds.
    public static int[] Scan(Bitmap bitmap) {
        var rect = new Rectangle(0, 0, bitmap.Width, bitmap.Height);
        var data = bitmap.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        int yellow = 0, pink = 0, minX = int.MaxValue, minY = int.MaxValue, maxX = -1, maxY = -1;
        try {
            var bytes = new byte[data.Stride * data.Height];
            Marshal.Copy(data.Scan0, bytes, 0, bytes.Length);
            for (int y = 0; y < data.Height; y++) {
                for (int x = 0; x < data.Width; x++) {
                    int i = y * data.Stride + x * 4;
                    int b = bytes[i], g = bytes[i + 1], r = bytes[i + 2];
                    if (r > 200 && g > 160 && b < 90 && r - b > 130) yellow++;
                    if (r > 150 && b > 130 && g < 90 && r - g > 90) {
                        pink++;
                        if (x < minX) minX = x; if (y < minY) minY = y;
                        if (x > maxX) maxX = x; if (y > maxY) maxY = y;
                    }
                }
            }
        } finally { bitmap.UnlockBits(data); }
        return new[] { yellow, pink, minX, minY, maxX, maxY };
    }

    // Light digits become black on white for the OCR.
    public static void LightText(Bitmap bitmap) {
        var rect = new Rectangle(0, 0, bitmap.Width, bitmap.Height);
        var data = bitmap.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        try {
            var bytes = new byte[data.Stride * data.Height];
            Marshal.Copy(data.Scan0, bytes, 0, bytes.Length);
            for (int i = 0; i + 3 < bytes.Length; i += 4) {
                int min = Math.Min(bytes[i], Math.Min(bytes[i + 1], bytes[i + 2]));
                byte v = (byte)(min > 190 ? 0 : 255);
                bytes[i] = v; bytes[i + 1] = v; bytes[i + 2] = v; bytes[i + 3] = 255;
            }
            Marshal.Copy(bytes, 0, data.Scan0, bytes.Length);
        } finally { bitmap.UnlockBits(data); }
    }
}
'@

function Read-DungeonBadge($window) {
    $scale = [Math]::Max(0.5, $window.Height / 1080.0)
    $w = [Math]::Min($window.Width, [int](130 * $scale))
    $h = [Math]::Min($window.Height, [int](130 * $scale))
    $region = $window.Clone((New-Object Drawing.Rectangle ($window.Width - $w), 0, $w, $h), $window.PixelFormat)
    try {
        $scan = [DungeonBadge]::Scan($region)
        $area = $scale * $scale
        $inDungeon = ($scan[0] -ge 250 * $area) -and ($scan[1] -ge 120 * $area)
        $stasis = $null
        if ($inDungeon -and $scan[4] -gt $scan[2] -and $scan[5] -gt $scan[3]) {
            # The digit sits inside the diamond: zoom it, keep the light pixels.
            $bw = $scan[4] - $scan[2] + 1; $bh = $scan[5] - $scan[3] + 1
            $zoom = 3
            $cell = New-Object Drawing.Bitmap ($bw * $zoom), ($bh * $zoom), ([Drawing.Imaging.PixelFormat]::Format32bppArgb)
            $g = [Drawing.Graphics]::FromImage($cell)
            try {
                $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                $g.DrawImage($region, (New-Object Drawing.Rectangle 0, 0, $cell.Width, $cell.Height),
                    (New-Object Drawing.Rectangle $scan[2], $scan[3], $bw, $bh), [Drawing.GraphicsUnit]::Pixel)
            } finally { $g.Dispose() }
            [DungeonBadge]::LightText($cell)
            # A lone digit is invisible to Windows OCR: give it a word to sit next to
            # ("Stasis") and three copies, then vote.
            $font = New-Object Drawing.Font 'Arial', ([float]($cell.Height * 0.35)), ([Drawing.FontStyle]::Bold), ([Drawing.GraphicsUnit]::Pixel)
            $measure = [Drawing.Graphics]::FromImage($cell)
            try { $prefixW = [int]$measure.MeasureString('Stasis ', $font).Width } finally { $measure.Dispose() }
            $gap = [int]($cell.Width * 0.5)
            $padded = New-Object Drawing.Bitmap ($prefixW + 3 * $cell.Width + 2 * $gap + 40), ($cell.Height + 40)
            $pg = [Drawing.Graphics]::FromImage($padded)
            try {
                $pg.Clear([Drawing.Color]::White)
                $pg.DrawString('Stasis ', $font, [Drawing.Brushes]::Black, 20, (20 + $cell.Height * 0.32))
                for ($k = 0; $k -lt 3; $k++) { $pg.DrawImage($cell, 20 + $prefixW + $k * ($cell.Width + $gap), 20) }
            } finally { $pg.Dispose(); $cell.Dispose(); $font.Dispose() }
            try {
                $words = @((Read-MarketBitmap $padded | ConvertFrom-Json).lines | ForEach-Object { $_.words } | ForEach-Object { $_.text })
            } finally { $padded.Dispose() }
            $votes = @{}
            foreach ($word in $words) {
                if ($word -match '^[A-Za-z]{3,}$') { continue }
                $d = ($word -replace '[Il|]', '1' -replace '[Oo]', '0' -replace '[Ss]', '5' -replace '[^0-9]', '')
                if ($d -match '^(10|[1-9])$') { $votes[$d] = 1 + [int]$votes[$d] }
            }
            $digits = ''
            if ($votes.Count -gt 0) { $digits = ($votes.GetEnumerator() | Sort-Object Value -Descending | Select-Object -First 1).Key }
            if ($digits -match '^(10|[1-9])$') { $stasis = [int]$digits }
        }
        [pscustomobject]@{ inDungeon = $inDungeon; stasis = $stasis; yellow = $scan[0]; pink = $scan[1] } | ConvertTo-Json -Compress
    } finally { $region.Dispose() }
}
