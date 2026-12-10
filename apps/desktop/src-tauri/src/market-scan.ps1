# Market scan: while the player turns the Mercadillo's pages in Wakfu, read the list each time
# it changes and settles. Runs after market-ocr.ps1 (Get-MarketBitmap, Get-MarketOcr).
# Only the window's picture is taken (PrintWindow, like a screenshot): no input to Wakfu.
# stdout, one JSON line each: an OCR capture of the list (window coordinates), or
# { status: 'no-market' | 'error', message? } when there is nothing to read.
Add-Type -ReferencedAssemblies System.Drawing @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class ScanPixels {
    // Grey levels of every 3rd pixel of a region: enough to see a page change, cheap to compare.
    public static byte[] Sample(Bitmap bitmap, Rectangle area) {
        area.Intersect(new Rectangle(0, 0, bitmap.Width, bitmap.Height));
        if (area.Width < 3 || area.Height < 3) return new byte[0];
        var data = bitmap.LockBits(area, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        try {
            var bytes = new byte[data.Stride * area.Height];
            Marshal.Copy(data.Scan0, bytes, 0, bytes.Length);
            var sample = new byte[(area.Width / 3) * (area.Height / 3)];
            int k = 0;
            for (int y = 0; y + 2 < area.Height; y += 3)
                for (int x = 0; x + 2 < area.Width && k < sample.Length; x += 3) {
                    int i = y * data.Stride + x * 4;
                    sample[k++] = (byte)((bytes[i] + bytes[i + 1] * 2 + bytes[i + 2]) / 4);
                }
            return sample;
        } finally { bitmap.UnlockBits(data); }
    }
    // The coloured marks of the «Encantamiento» column: socket icons and the sublimation
    // scroll. Each is a blob of saturated pixels 14–26 px wide at 1080p. An empty socket is
    // an outline with a loose dot inside (a second blob within it); a socket with a shard is
    // one solid blob. Measured on a 2026-12-09 capture: hue red 4–15°, gold 40–44°,
    // green 96°, blue 181°. Returns x, y, w, h, colour (1 red, 2 green, 3 blue, 4 gold), full.
    public static int[][] Marks(Bitmap bitmap, Rectangle area) {
        area.Intersect(new Rectangle(0, 0, bitmap.Width, bitmap.Height));
        var result = new List<int[]>();
        if (area.Width < 4 || area.Height < 4) return result.ToArray();
        var data = bitmap.LockBits(area, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        var bytes = new byte[data.Stride * area.Height];
        try { Marshal.Copy(data.Scan0, bytes, 0, bytes.Length); } finally { bitmap.UnlockBits(data); }
        int W = area.Width, H = area.Height;
        var hue = new int[W * H];
        for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
            int i = y * data.Stride + x * 4; int B = bytes[i], G = bytes[i + 1], R = bytes[i + 2];
            int max = Math.Max(R, Math.Max(G, B)), min = Math.Min(R, Math.Min(G, B));
            if (max < 110 || max - min < 70) { hue[y * W + x] = -1; continue; }
            double d = max - min, h;
            if (max == R) h = 60 * (((G - B) / d) % 6); else if (max == G) h = 60 * ((B - R) / d + 2); else h = 60 * ((R - G) / d + 4);
            hue[y * W + x] = (int)(h < 0 ? h + 360 : h);
        }
        var label = new int[W * H]; var blobs = new List<int[]>(); var stack = new Stack<int>();
        for (int start = 0; start < W * H; start++) {
            if (hue[start] < 0 || label[start] != 0) continue;
            int id = blobs.Count + 1, x0 = W, y0 = H, x1 = 0, y1 = 0, n = 0; var hues = new List<int>();
            label[start] = id; stack.Push(start);
            while (stack.Count > 0) {
                int p = stack.Pop(), px = p % W, py = p / W; n++; hues.Add(hue[p]);
                x0 = Math.Min(x0, px); y0 = Math.Min(y0, py); x1 = Math.Max(x1, px); y1 = Math.Max(y1, py);
                for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
                    int qx = px + dx, qy = py + dy; if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
                    int q = qy * W + qx; if (hue[q] >= 0 && label[q] == 0) { label[q] = id; stack.Push(q); }
                }
            }
            hues.Sort();
            blobs.Add(new[] { x0, y0, x1 - x0 + 1, y1 - y0 + 1, n, hues[hues.Count / 2] });
        }
        foreach (var b in blobs) {
            if (b[2] < 14 || b[2] > 26 || b[3] < 14 || b[3] > 26 || b[4] < 40) continue;
            int h = b[5];
            int colour = h < 25 || h > 340 ? 1 : h >= 30 && h < 62 ? 4 : h >= 70 && h < 160 ? 2 : h >= 165 && h < 235 ? 3 : 0;
            if (colour == 0) continue;
            bool hollow = false;
            foreach (var o in blobs) {
                if (o == b || o[4] < 8) continue;
                if (o[0] > b[0] && o[1] > b[1] && o[0] + o[2] < b[0] + b[2] && o[1] + o[3] < b[1] + b[3]) { hollow = true; break; }
            }
            result.Add(new[] { area.X + b[0], area.Y + b[1], b[2], b[3], colour, hollow ? 0 : 1 });
        }
        return result.ToArray();
    }
    // Share of samples that changed visibly; 1 when the regions are not comparable.
    public static double Diff(byte[] a, byte[] b) {
        if (a == null || b == null || a.Length == 0 || a.Length != b.Length) return 1;
        int changed = 0;
        for (int i = 0; i < a.Length; i++) if (Math.Abs(a[i] - b[i]) > 24) changed++;
        return changed / (double)a.Length;
    }
}
'@

function Write-Status($status, $message) {
    $value = [ordered]@{ status = $status }
    if ($message) { $value.message = $message }
    [Console]::Out.WriteLine(($value | ConvertTo-Json -Compress))
    [Console]::Out.Flush()
}

# The list is the band from the header (Nombre … Precio) to the footer («Página 3/54»).
# The columns are far apart: the OCR gives each header word as its own line, so the header
# is every line at the height of «Precio» (as on a 2026-12-09 capture of the Mercadillo).
function Find-Table($ocr, $width, $height) {
    $price = $ocr.lines | Where-Object { $_.text -match '^(?i)\W*(precio|price|prix)\b' } | Select-Object -First 1
    if (!$price) { return $null }
    $py = $price.words[0].y
    $name = $ocr.lines | Where-Object { $_.text -match '(?i)^\W*(nombre|name|nom)\b' -and [math]::Abs($_.words[0].y - $py) -le 10 } | Select-Object -First 1
    if (!$name) { return $null }
    # Only between «Nombre» and «Precio»: the type list on the left sits at the same height.
    $from = $name.words[0].x; $to = $price.words[0].x + $price.words[0].w
    $band = @($ocr.lines | Where-Object { [math]::Abs($_.words[0].y - $py) -le 10 -and $_.words[0].x -ge $from - 2 -and $_.words[0].x -le $to })
    $words = @($band | ForEach-Object { $_.words })
    $top = ($words | ForEach-Object { $_.y } | Measure-Object -Minimum).Minimum
    $left = ($words | ForEach-Object { $_.x } | Measure-Object -Minimum).Minimum
    $right = ($words | ForEach-Object { $_.x + $_.w } | Measure-Object -Maximum).Maximum
    $footer = $ocr.lines | Where-Object { $_.text -match '(?i)p.gina|page' -and $_.words[0].y -gt $top } | Select-Object -First 1
    $bottom = if ($footer) { ($footer.words | ForEach-Object { $_.y + $_.h } | Measure-Object -Maximum).Maximum } else { $height }
    # From ~60 px above the header: the active filters («Legendario», «Épico»…) tell a piece's rarity.
    $x = [math]::Max(0, [int]$left - 60); $y = [math]::Max(0, [int]$top - 60)
    $w = [math]::Min($width - $x, [int]($right - $x) + 220); $h = [math]::Min($height - $y, [int]($bottom - $y) + 10)
    if ($w -lt 100 -or $h -lt 110) { return $null }
    return New-Object Drawing.Rectangle $x, $y, $w, $h
}

# OCR of the table only (faster than the window), moved back to window coordinates.
function Read-Table($bitmap, $table) {
    $crop = $bitmap.Clone($table, $bitmap.PixelFormat)
    try { $ocr = Get-MarketOcr $crop } finally { $crop.Dispose() }
    foreach ($line in $ocr.lines) { foreach ($word in $line.words) { $word.x += $table.X; $word.y += $table.Y } }
    $ocr.width = $bitmap.Width; $ocr.height = $bitmap.Height
    # The «Encantamiento» column, from its header to «Cantidad»: socket and scroll marks.
    # By word: the OCR may join «Encantamiento Cantidad» into one line.
    $all = @($ocr.lines | ForEach-Object { $_.words })
    $enchant = $all | Where-Object { $_.text -match '(?i)^\W*encant' } | Select-Object -First 1
    $amount = $all | Where-Object { $_.text -match '(?i)^\W*cant' -and $_.x -gt $enchant.x } | Select-Object -First 1
    if ($enchant -and $amount) {
        $ex = [int]$enchant.x - 30; $ey = [int]($enchant.y + $enchant.h + 4)
        $area = New-Object Drawing.Rectangle $ex, $ey, ([int]$amount.x - 6 - $ex), ($table.Y + $table.Height - $ey)
        $ocr.marks = @([ScanPixels]::Marks($bitmap, $area) | ForEach-Object { [ordered]@{ x = $_[0]; y = $_[1]; w = $_[2]; h = $_[3]; color = $_[4]; full = [bool]$_[5] } })
    }
    return $ocr
}

$table = $null; $previous = $null; $emitted = $null; $lastLook = [DateTime]::MinValue; $lastStatus = ''
while ($true) {
    if ($ElioscopePid -and !(Get-Process -Id $ElioscopePid -ErrorAction SilentlyContinue)) { exit }
    $bitmap = $null
    try {
        if (!$table -and ([DateTime]::Now - $lastLook).TotalSeconds -lt 2) {
            Start-Sleep -Milliseconds 350
            continue
        }
        $bitmap = Get-MarketBitmap
        if (!$table) {
            # No list known yet: a full read every 2 s until the market shows up.
            $lastLook = [DateTime]::Now
            $ocr = Get-MarketOcr $bitmap
            $table = Find-Table $ocr $bitmap.Width $bitmap.Height
            if ($table) {
                $ocr = Read-Table $bitmap $table
                [Console]::Out.WriteLine(($ocr | ConvertTo-Json -Depth 5 -Compress)); [Console]::Out.Flush()
                $emitted = [ScanPixels]::Sample($bitmap, $table); $previous = $emitted; $lastStatus = ''
            } elseif ($lastStatus -ne 'no-market') { Write-Status 'no-market'; $lastStatus = 'no-market' }
        } else {
            $sample = [ScanPixels]::Sample($bitmap, $table)
            # Read once the list has settled (two equal looks) and differs from the last read:
            # the page is turned and drawn. A row lit up by the mouse is a small change.
            if ([ScanPixels]::Diff($sample, $previous) -lt 0.002 -and [ScanPixels]::Diff($sample, $emitted) -gt 0.01) {
                $ocr = Read-Table $bitmap $table
                if (Find-Table $ocr $bitmap.Width $bitmap.Height) {
                    [Console]::Out.WriteLine(($ocr | ConvertTo-Json -Depth 5 -Compress)); [Console]::Out.Flush()
                    $emitted = $sample
                } else {
                    # The market was closed or moved: look for it again.
                    $table = $null; $emitted = $null
                }
            }
            $previous = $sample
        }
    } catch {
        $message = $_.Exception.GetBaseException().Message
        if ($lastStatus -ne $message) { Write-Status 'error' $message; $lastStatus = $message }
        $table = $null; Start-Sleep -Milliseconds 1500
    } finally {
        if ($bitmap) { $bitmap.Dispose() }
    }
    Start-Sleep -Milliseconds 350
}
