# Reader mode worker: stays open and reads one screen region per request.
# stdin:  "x y w h" in physical screen pixels (one request per line)
# stdout: one JSON line per request: { lines: [{ text, x, y, w, h }] } in screen pixels
# Only the screen is read, like a screenshot: no game memory, no input.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Drawing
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
    // Shard lines in the game's item box are orange.
    public static string Tint(Bitmap bitmap, int rx, int ry, int rw, int rh) {
        int stride; var b = Bytes(bitmap, out stride);
        int orange = 0, total = 0;
        for (int y = Math.Max(0, ry); y < Math.Min(bitmap.Height, ry + rh); y += 2)
            for (int x = Math.Max(0, rx); x < Math.Min(bitmap.Width, rx + rw); x += 2) {
                int i = y * stride + x * 4; int B = b[i], G = b[i + 1], R = b[i + 2];
                if (R > 150 || G > 150) total++;
                if (R > 185 && G > 105 && G < 190 && B < 100 && R - G > 45) orange++;
            }
        return total > 6 && orange / (double)total > 0.35 ? "orange" : null;
    }
    // Socket marks sit just above the type line ([Coraza]): red square, green pentagon,
    // blue triangle, yellow circle (any colour). 1 red, 2 green, 3 blue, 4 any, in order.
    public static int[] Sockets(Bitmap bitmap, int rx, int ry) {
        int stride; var b = Bytes(bitmap, out stride);
        var found = new List<int>(); int lastX = -100;
        int y0 = Math.Max(0, ry - 26), y1 = Math.Min(bitmap.Height, Math.Max(0, ry - 3));
        for (int x = Math.Max(0, rx - 26); x < Math.Min(bitmap.Width, rx + 150); x++) {
            var votes = new int[5];
            for (int y = y0; y < y1; y++) {
                int i = y * stride + x * 4; int B = b[i], G = b[i + 1], R = b[i + 2];
                if (R > 170 && G < 80 && B < 80) votes[1]++;
                else if (G > 140 && R < 120 && B < 110) votes[2]++;
                else if (B > 170 && R < 110 && G < 200) votes[3]++;
                else if (R > 200 && G > 160 && B < 90) votes[4]++;
            }
            int best = 1;
            for (int k = 2; k <= 4; k++) if (votes[k] > votes[best]) best = k;
            if (votes[best] >= 4) {
                if (x - lastX > 4 && found.Count < 4) found.Add(best);
                lastX = x;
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
        $x, $y, $w, $h = $parts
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
        $lines = @(); $sockets = @()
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
            $lines += $entry
            if ($sockets.Count -eq 0 -and $line.Text -match '^[\[\(][\p{L} ]{3,24}[\]\)]$') { $sockets = [ReaderPixels]::Sockets($shot, $lx, $ly) }
        }
        $shot.Dispose()
        $pixels.Dispose(); $random.Dispose(); $stream.Dispose()
        [Console]::Out.WriteLine(([ordered]@{ lines = $lines; sockets = @($sockets) } | ConvertTo-Json -Depth 4 -Compress))
    } catch {
        [Console]::Out.WriteLine('{"lines":[]}')
    }
    [Console]::Out.Flush()
}
