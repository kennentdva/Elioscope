$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Drawing

function Get-MarketBitmap {
    $clients = @(Get-Process -Name Wakfu,java,javaw -ErrorAction SilentlyContinue | Where-Object {
        $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -match '\bWAKFU\b' -and
        ($_.ProcessName -eq 'Wakfu' -or $_.Path -match '[\\/]wakfu[\\/]')
    })
    if ($clients.Count -eq 0) { throw 'Abre Wakfu y muestra en su ventana lo que quieras leer.' }
    if ($clients.Count -gt 1) { throw 'Se encontraron varios clientes de Wakfu. Deja abierto el cliente que quieras revisar.' }
    Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class MarketCapture {
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr window, IntPtr dc, uint flags);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
}
'@
    $window = $clients[0].MainWindowHandle
    if ([MarketCapture]::IsIconic($window)) { throw 'Restaura la ventana de Wakfu para poder leerla.' }
    [void][MarketCapture]::SetThreadDpiAwarenessContext([IntPtr](-4))
    $rect = New-Object MarketCapture+Rect
    if (![MarketCapture]::GetClientRect($window, [ref]$rect) -or $rect.Right -lt 1 -or $rect.Bottom -lt 1 -or
        [long]$rect.Right * $rect.Bottom -gt 33554432) { throw 'Dimensiones de ventana incompatibles.' }
    $bitmap = New-Object Drawing.Bitmap($rect.Right, $rect.Bottom)
    try {
        $graphics = [Drawing.Graphics]::FromImage($bitmap)
        try {
            $dc = $graphics.GetHdc()
            try {
                if (![MarketCapture]::PrintWindow($window, $dc, 3)) { throw 'Wakfu no pudo proporcionar la imagen de la ventana.' }
            } finally { $graphics.ReleaseHdc($dc) }
        } finally { $graphics.Dispose() }
        return $bitmap
    } catch { $bitmap.Dispose(); throw }
}

function Read-MarketBitmap($bitmap) {
    Get-MarketOcr $bitmap | ConvertTo-Json -Depth 5 -Compress
}

# The OCR of a bitmap as { width, height, lines: [{ text, words: [{ text, x, y, w, h }] }] }.
function Get-MarketOcr($bitmap) {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
    $null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    if (!$engine) { throw 'Instala el reconocimiento de texto de tu idioma en Windows.' }
    $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    } | Select-Object -First 1
    function Await-Result($operation, [Type]$resultType) {
        $task = $asTask.MakeGenericMethod($resultType).Invoke($null, @($operation))
        return $task.GetAwaiter().GetResult()
    }
    $stream = New-Object IO.MemoryStream
    try {
        $bitmap.Save($stream, [Drawing.Imaging.ImageFormat]::Png)
        $stream.Position = 0
        $random = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($stream)
        $decoder = Await-Result ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($random)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $pixels = Await-Result ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime])
        $result = Await-Result ($engine.RecognizeAsync($pixels)) ([Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime])
        $lines = @()
        foreach ($line in $result.Lines) {
            if ([string]::IsNullOrWhiteSpace($line.Text)) { continue }
            $words = @()
            foreach ($word in $line.Words) {
                if ([string]::IsNullOrWhiteSpace($word.Text)) { continue }
                $rect = $word.BoundingRect
                $words += [ordered]@{
                    text = $word.Text
                    x = [math]::Round($rect.X, 1)
                    y = [math]::Round($rect.Y, 1)
                    w = [math]::Round($rect.Width, 1)
                    h = [math]::Round($rect.Height, 1)
                }
            }
            if ($words.Count -gt 0) {
                $lines += [ordered]@{ text = $line.Text; words = $words }
            }
        }
        [ordered]@{
            width = $bitmap.Width
            height = $bitmap.Height
            lines = $lines
        }
    } finally {
        if ($pixels) { $pixels.Dispose() }
        if ($random) { $random.Dispose() }
        $stream.Dispose()
    }
}
