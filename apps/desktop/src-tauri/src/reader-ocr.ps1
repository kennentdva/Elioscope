# Reader mode worker: stays open and reads one screen region per request.
# stdin:  "x y w h" in physical screen pixels (one request per line)
# stdout: one JSON line per request: { lines: [{ text, x, y, w, h }] } in screen pixels
# Only the screen is read, like a screenshot: no game memory, no input.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -ReferencedAssemblies System.Drawing @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class ReaderDpi {
    [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
}
// Pixel checks in compiled code: PowerShell's GetPixel loop took seconds per read.
public static class ReaderPixels {
    // One copy of the pixels per screenshot, shared by every line of that read.
    static Bitmap cached; static byte[] cachedBytes; static int cachedStride;
    static byte[] Bytes(Bitmap bitmap, out int stride) {
        if (ReferenceEquals(bitmap, cached)) { stride = cachedStride; return cachedBytes; }
        var rect = new Rectangle(0, 0, bitmap.Width, bitmap.Height);
        var data = bitmap.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        try {
            stride = data.Stride;
            var bytes = new byte[data.Stride * data.Height];
            Marshal.Copy(data.Scan0, bytes, 0, bytes.Length);
            cached = bitmap; cachedBytes = bytes; cachedStride = stride;
            return bytes;
        } finally { bitmap.UnlockBits(data); }
    }
    // Shard lines in the game's item box are orange, whatever the shard (the green, pink or
    // blue mark in front is only the stat's icon). On a 2026-12-09 capture that orange was
    // (165, 119, 60) and the other lines a neutral grey (170, 170, 170): the hue decides, not
    // the brightness, which depends on the screen and the game's settings.
    public static string Tint(Bitmap bitmap, int rx, int ry, int rw, int rh) {
        int stride; var b = Bytes(bitmap, out stride);
        int orange = 0, total = 0;
        for (int y = Math.Max(0, ry); y < Math.Min(bitmap.Height, ry + rh); y += 2)
            for (int x = Math.Max(0, rx); x < Math.Min(bitmap.Width, rx + rw); x += 2) {
                int i = y * stride + x * 4; int B = b[i], G = b[i + 1], R = b[i + 2];
                if (Math.Max(R, Math.Max(G, B)) > 110) total++;
                if (R > 120 && R - G > 25 && G - B > 30 && R - B > 70) orange++;
            }
        return total > 6 && orange / (double)total > 0.35 ? "orange" : null;
    }
    // Socket marks sit in a row between the name and the type line ([Coraza]): red square,
    // green pentagon, blue triangle, gold circle (any colour) → 1 red, 2 green, 3 blue, 4 any,
    // left to right. They are thin outlines 3 px apart, so each column is classed by hue (not
    // by brightness) and the row is cut at gaps of 3+ empty columns. On 1080p an icon is
    // 17–19 px wide; runs far narrower or wider (the item picture) are not sockets.
    // «73 Dominio 🌿🌀»: the elements chosen for a «de N elementos» stat are drawn as icons
    // after the word, ~26 px apart and 10–15 px wide at 1080p. Their hue on a 2026-12-09
    // capture: fire 20–24°, earth 68°, water 182°, air 291°; the text is grey and stays out.
    // Returns 0 fire, 1 water, 2 earth, 3 air, left to right.
    public static int[] Elements(Bitmap bitmap, int x0, int y0, int h) {
        int stride; var b = Bytes(bitmap, out stride);
        var found = new List<int>();
        int y1 = Math.Min(bitmap.Height, y0 + h + 3); y0 = Math.Max(0, y0 - 3);
        int x1 = Math.Min(bitmap.Width, x0 + 130);
        var hues = new List<double>(); int start = -1, end = -1, gap = 0;
        for (int x = Math.Max(0, x0); x <= x1 + 2 && found.Count < 4; x++) {
            int count = 0;
            if (x < x1) for (int y = y0; y < y1; y++) {
                int i = y * stride + x * 4; int B = b[i], G = b[i + 1], R = b[i + 2];
                int max = Math.Max(R, Math.Max(G, B)), min = Math.Min(R, Math.Min(G, B));
                if (max < 120 || max - min < 60) continue;
                double d = max - min, hue;
                if (max == R) hue = 60 * (((G - B) / d) % 6); else if (max == G) hue = 60 * ((B - R) / d + 2); else hue = 60 * ((R - G) / d + 4);
                if (hue < 0) hue += 360;
                hues.Add(hue); count++;
            }
            if (count >= 2) { if (start < 0) start = x; end = x; gap = 0; }
            else if (start >= 0 && ++gap >= 2) {
                int width = end - start + 1;
                hues.Sort(); double median = hues[hues.Count / 2];
                int element = median >= 8 && median < 40 ? 0 : median >= 165 && median < 205 ? 1 : median >= 50 && median < 95 ? 2 : median >= 260 && median < 320 ? 3 : -1;
                if (width >= 6 && width <= 22 && element >= 0 && !found.Contains(element)) found.Add(element);
                start = -1; hues.Clear();
            } else if (start < 0) hues.Clear();
        }
        return found.ToArray();
    }
    static int Hue(int R, int G, int B) {
        int max = Math.Max(R, Math.Max(G, B)), min = Math.Min(R, Math.Min(G, B));
        if (max < 110 || max - min < 70) return 0;
        double d = max - min, h;
        if (max == R) h = 60 * (((G - B) / d) % 6); else if (max == G) h = 60 * ((B - R) / d + 2); else h = 60 * ((R - G) / d + 4);
        if (h < 0) h += 360;
        if (h < 20 || h > 340) return 1;
        if (h >= 35 && h < 65) return 4;
        if (h >= 75 && h < 160) return 2;
        if (h >= 170 && h < 230) return 3;
        return 0;
    }
    // x0: where the row may start. The type line's text starts after a small icon, ~25 px right
    // of the first socket; the price line starts with the row. Further left is the item picture.
    public static int[] Sockets(Bitmap bitmap, int x0, int y0, int y1) {
        int stride; var b = Bytes(bitmap, out stride);
        y0 = Math.Max(0, y0); y1 = Math.Min(bitmap.Height, y1);
        var found = new List<int>();
        int start = -1, end = -1, gap = 0; var votes = new int[5];
        x0 = Math.Max(0, x0); int x1 = Math.Min(bitmap.Width, x0 + 180);
        for (int x = x0; x <= x1 + 3 && found.Count < 4; x++) {
            int best = 0;
            if (x < x1) {
                var column = new int[5];
                for (int y = y0; y < y1; y++) { int i = y * stride + x * 4; column[Hue(b[i + 2], b[i + 1], b[i])]++; }
                for (int k = 1; k <= 4; k++) if (column[k] > 0 && (best == 0 || column[k] > column[best])) best = k;
            }
            if (best > 0) {
                if (start < 0) { start = x; votes = new int[5]; }
                votes[best]++; end = x; gap = 0;
            } else if (start >= 0 && ++gap >= 3) {
                int width = end - start + 1, colour = 1;
                for (int k = 2; k <= 4; k++) if (votes[k] > votes[colour]) colour = k;
                if (width >= 10 && width <= 26) found.Add(colour);
                start = -1;
            }
        }
        return found.ToArray();
    }
}
'@
[void][ReaderDpi]::SetThreadDpiAwarenessContext([IntPtr](-4))
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (!$engine) { [Console]::Out.WriteLine('{"error":"Instala el reconocimiento de texto de tu idioma en Windows."}'); exit 1 }
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Await-Result($operation, [Type]$resultType) {
    $task = $asTask.MakeGenericMethod($resultType).Invoke($null, @($operation))
    return $task.GetAwaiter().GetResult()
}
$scale = 2
while ($true) {
    $request = [Console]::In.ReadLine()
    if ($null -eq $request) { break }
    try {
        $parts = $request.Trim([char]0xFEFF, ' ').Split(' ') | ForEach-Object { [int]$_ }
        if ($parts.Count -ne 4 -or $parts[2] -lt 20 -or $parts[3] -lt 20 -or $parts[2] -gt 2400 -or $parts[3] -gt 2400) { throw 'bad request' }
        $capture = [Drawing.Rectangle]::new($parts[0], $parts[1], $parts[2], $parts[3])
        $visible = [Drawing.Rectangle]::Intersect($capture, [Windows.Forms.SystemInformation]::VirtualScreen)
        if ($visible.Width -lt 20 -or $visible.Height -lt 20) { throw 'capture outside the desktop' }
        $x, $y, $w, $h = $visible.X, $visible.Y, $visible.Width, $visible.Height
        $shot = New-Object Drawing.Bitmap $w, $h
        $g = [Drawing.Graphics]::FromImage($shot); $g.CopyFromScreen($x, $y, 0, 0, $shot.Size); $g.Dispose()
        # Game fonts are small: twice the size reads far better.
        $big = New-Object Drawing.Bitmap ($w * $scale), ($h * $scale)
        $g = [Drawing.Graphics]::FromImage($big); $g.InterpolationMode = 'HighQualityBicubic'; $g.DrawImage($shot, 0, 0, $w * $scale, $h * $scale); $g.Dispose()
        $stream = New-Object IO.MemoryStream
        $big.Save($stream, [Drawing.Imaging.ImageFormat]::Bmp); $big.Dispose(); $stream.Position = 0
        $random = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($stream)
        $decoder = Await-Result ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($random)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $pixels = Await-Result ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime])
        $result = Await-Result ($engine.RecognizeAsync($pixels)) ([Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime])
        $lines = @(); $sockets = @(); $priceSockets = @()
        foreach ($line in $result.Lines) {
            $words = @(foreach ($word in $line.Words) { $word.BoundingRect })
            if ([string]::IsNullOrWhiteSpace($line.Text) -or $words.Length -eq 0) { continue }
            $first = $words[0]; $last = $words[$words.Length - 1]
            $top = ($words | ForEach-Object { $_.Y } | Measure-Object -Minimum).Minimum
            $bottom = ($words | ForEach-Object { $_.Y + $_.Height } | Measure-Object -Maximum).Maximum
            $lx = [int]($first.X / $scale); $ly = [int]($top / $scale)
            $lw = [int](($last.X + $last.Width - $first.X) / $scale); $lh = [int](($bottom - $top) / $scale)
            $entry = [ordered]@{ text = $line.Text; x = $x + $lx; y = $y + $ly; w = $lw; h = $lh }
            $tint = [ReaderPixels]::Tint($shot, $lx, $ly, $lw, $lh)
            if ($tint) { $entry.tint = $tint }
            # «73 Dominio» / «39 Resistencia» with nothing but OCR junk after the word: a stat
            # «de N elementos», whose chosen elements are the icons right after it.
            $words2 = @($line.Words)
            $at = -1; for ($k = 0; $k -lt $words2.Length; $k++) { if ($words2[$k].Text -match '^(?i)(dominio|resistencia)$') { $at = $k } }
            if ($at -ge 0 -and -not (@($words2 | Select-Object -Skip ($at + 1)) | Where-Object { $_.Text -match '\p{L}{3}' })) {
                $wr = $words2[$at].BoundingRect
                $chosen = [ReaderPixels]::Elements($shot, [int](($wr.X + $wr.Width) / $scale) + 2, $ly, $lh)
                if ($chosen.Length -gt 0) { $entry.elements = @($chosen) }
            }
            $lines += $entry
            # The socket row sits just above the type line ([Botas]); if the OCR missed that line,
            # above the price line instead.
            # An inventory tooltip can put the level on the same OCR line as «(Bastón (Dos manos))».
            if ($sockets.Count -eq 0 -and $line.Text -match '^(?:[^\[\(]{1,5}\s)?[\[\(][\p{L} ()-]{3,48}[\]\)](?:\s+Niv\.?\s*\d{0,3})?\s*$') { $sockets = [ReaderPixels]::Sockets($shot, $lx - 30, $ly - 26, $ly - 3) }
            elseif ($sockets.Count -eq 0 -and $line.Text -match '^Prec') { $priceSockets = [ReaderPixels]::Sockets($shot, $lx - 4, $ly - 48, $ly - 24) }
        }
        if ($sockets.Count -eq 0) { $sockets = $priceSockets }
        $shot.Dispose()
        $pixels.Dispose(); $random.Dispose(); $stream.Dispose()
        [Console]::Out.WriteLine(([ordered]@{ lines = $lines; sockets = @($sockets) } | ConvertTo-Json -Depth 4 -Compress))
    } catch {
        [Console]::Out.WriteLine('{"lines":[]}')
    }
    [Console]::Out.Flush()
}
