use serde::{Deserialize, Serialize};

const MAX_LINES: usize = 400;
const MAX_WORDS_PER_LINE: usize = 200;

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct OcrWord {
    pub text: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct OcrLine {
    pub text: String,
    pub words: Vec<OcrWord>,
}

/// A coloured mark of the Mercadillo's «Encantamiento» column (socket or sublimation
/// scroll): colour 1 red, 2 green, 3 blue, 4 gold; `full` when a shard sits in it.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct OcrMark {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub color: u8,
    pub full: bool,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct OcrCapture {
    pub width: u32,
    pub height: u32,
    pub lines: Vec<OcrLine>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub marks: Vec<OcrMark>,
}

pub(crate) fn parse_ocr_capture(raw: &str) -> Result<OcrCapture, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(OcrCapture {
            width: 0,
            height: 0,
            lines: Vec::new(),
            marks: Vec::new(),
        });
    }
    let mut capture: OcrCapture = serde_json::from_str(trimmed)
        .map_err(|_| "La salida del lector OCR de Windows no tiene un formato JSON válido.")?;
    capture.lines.truncate(MAX_LINES);
    capture.marks.truncate(MAX_LINES);
    for line in &mut capture.lines {
        line.words.truncate(MAX_WORDS_PER_LINE);
        line.words.retain(|word| {
            !word.text.trim().is_empty()
                && word.x.is_finite()
                && word.y.is_finite()
                && word.w.is_finite()
                && word.h.is_finite()
                && word.w >= 0.0
                && word.h >= 0.0
        });
    }
    capture
        .lines
        .retain(|line| !line.text.trim().is_empty() && !line.words.is_empty());
    Ok(capture)
}

#[cfg(windows)]
#[tauri::command]
pub async fn review_market_window() -> Result<OcrCapture, String> {
    use std::{os::windows::process::CommandExt, process::Command, time::Duration};
    let system = std::env::var_os("SystemRoot").ok_or("Windows no está disponible.")?;
    let executable =
        std::path::PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let script = concat!(
        include_str!("market-ocr.ps1"),
        "\ntry { $image = Get-MarketBitmap; try { Read-MarketBitmap $image } finally { $image.Dispose() } } catch { [Console]::Error.WriteLine($_.Exception.GetBaseException().Message); exit 1 }"
    );
    let mut command = Command::new(executable);
    command
        .creation_flags(0x08000000)
        .args(["-NoProfile", "-NonInteractive", "-Command", script]);
    let output = tokio::time::timeout(
        Duration::from_secs(25),
        tokio::process::Command::from(command)
            .kill_on_drop(true)
            .output(),
    )
    .await
    .map_err(|_| "La captura tardó demasiado. Revisa la ventana y vuelve a intentarlo.")?
    .map_err(|_| "No se pudo iniciar el lector de Windows.")?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr)
            .trim()
            .chars()
            .take(400)
            .collect());
    }
    parse_ocr_capture(&String::from_utf8_lossy(&output.stdout))
}

/// The Wakfu window as a PNG plus its OCR text, to read equipment by icon.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct WakfuCapture {
    #[serde(flatten)]
    pub capture: OcrCapture,
    /// Base64 PNG of the client area.
    pub png: String,
}

/// A 4K window is about 12 MB as base64 PNG; refuse anything far beyond.
const MAX_PNG_BASE64: usize = 48 * 1024 * 1024;

pub(crate) fn parse_wakfu_capture(raw: &str) -> Result<WakfuCapture, String> {
    #[derive(Deserialize)]
    struct Raw {
        png: String,
    }
    let trimmed = raw.trim();
    if trimmed.len() > MAX_PNG_BASE64 {
        return Err("La captura de Wakfu es demasiado grande.".into());
    }
    let image: Raw = serde_json::from_str(trimmed)
        .map_err(|_| "La captura de Wakfu no tiene un formato válido.")?;
    if image.png.is_empty() || !image.png.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'=')) {
        return Err("La captura de Wakfu no trae una imagen válida.".into());
    }
    Ok(WakfuCapture { capture: parse_ocr_capture(trimmed)?, png: image.png })
}

#[cfg(windows)]
#[tauri::command]
pub async fn capture_wakfu_window() -> Result<WakfuCapture, String> {
    use std::{os::windows::process::CommandExt, process::Command, time::Duration};
    let system = std::env::var_os("SystemRoot").ok_or("Windows no está disponible.")?;
    let executable =
        std::path::PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let script = concat!(
        include_str!("market-ocr.ps1"),
        "
try { $image = Get-MarketBitmap; try { $read = Read-MarketBitmap $image | ConvertFrom-Json; $png = New-Object IO.MemoryStream; try { $image.Save($png, [Drawing.Imaging.ImageFormat]::Png); $read | Add-Member -NotePropertyName png -NotePropertyValue ([Convert]::ToBase64String($png.ToArray())); $read | ConvertTo-Json -Depth 6 -Compress } finally { $png.Dispose() } } finally { $image.Dispose() } } catch { [Console]::Error.WriteLine($_.Exception.GetBaseException().Message); exit 1 }"
    );
    let mut command = Command::new(executable);
    command
        .creation_flags(0x08000000)
        .args(["-NoProfile", "-NonInteractive", "-Command", script]);
    let output = tokio::time::timeout(
        Duration::from_secs(30),
        tokio::process::Command::from(command)
            .kill_on_drop(true)
            .output(),
    )
    .await
    .map_err(|_| "La captura tardó demasiado. Vuelve a intentarlo.")?
    .map_err(|_| "No se pudo iniciar el lector de Windows.")?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr)
            .trim()
            .chars()
            .take(400)
            .collect());
    }
    parse_wakfu_capture(&String::from_utf8_lossy(&output.stdout))
}

/// Text lines of the whole Wakfu window, read from outside (PrintWindow + Windows OCR, as the
/// market reader). Used to find the fight's challenge; nothing is sent to the game.
#[cfg(windows)]
pub(crate) async fn read_wakfu_lines() -> Result<Vec<String>, String> {
    use std::{os::windows::process::CommandExt, process::Command, time::Duration};
    let system = std::env::var_os("SystemRoot").ok_or("Windows no está disponible.")?;
    let executable =
        std::path::PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let script = concat!(
        include_str!("market-ocr.ps1"),
        "
try { $image = Get-MarketBitmap; try { Read-MarketBitmap $image } finally { $image.Dispose() } } catch { [Console]::Error.WriteLine($_.Exception.GetBaseException().Message); exit 1 }"
    );
    let mut command = Command::new(executable);
    command
        .creation_flags(0x08000000)
        .args(["-NoProfile", "-NonInteractive", "-Command", script]);
    let output = tokio::time::timeout(
        Duration::from_secs(15),
        tokio::process::Command::from(command).kill_on_drop(true).output(),
    )
    .await
    .map_err(|_| "timeout".to_string())?
    .map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().chars().take(200).collect());
    }
    let capture = parse_ocr_capture(&String::from_utf8_lossy(&output.stdout))?;
    Ok(capture.lines.into_iter().map(|line| line.text).collect())
}

#[cfg(not(windows))]
pub(crate) async fn read_wakfu_lines() -> Result<Vec<String>, String> {
    Err("solo Windows".to_string())
}

#[cfg(test)]
mod tests {
    use super::{parse_ocr_capture, parse_wakfu_capture};

    #[test]
    fn a_wakfu_capture_keeps_its_png_and_text() {
        let json = r#"{"width":2,"height":1,"png":"iVBORw0KGgo=","lines":[{"text":"Equipables (3)","words":[{"text":"Equipables","x":1.0,"y":2.0,"w":3.0,"h":4.0}]}]}"#;
        let capture = parse_wakfu_capture(json).unwrap();
        assert_eq!(capture.png, "iVBORw0KGgo=");
        assert_eq!(capture.capture.lines[0].text, "Equipables (3)");
        assert!(parse_wakfu_capture(r#"{"width":1,"height":1,"png":"<script>","lines":[]}"#).is_err());
        assert!(parse_wakfu_capture(r#"{"width":1,"height":1,"lines":[]}"#).is_err());
    }

    #[test]
    fn parses_valid_word_coordinates_and_drops_empty_entries() {
        let json = r#"{"width":1920,"height":1080,"lines":[{"text":"Fecha Nombre Precio","words":[{"text":"Fecha","x":100.0,"y":200.0,"w":40.0,"h":16.0},{"text":"   ","x":150.0,"y":200.0,"w":5.0,"h":16.0}]}]}"#;
        let parsed = parse_ocr_capture(json).unwrap();
        assert_eq!(parsed.width, 1920);
        assert_eq!(parsed.lines.len(), 1);
        assert_eq!(parsed.lines[0].words.len(), 1);
        assert_eq!(parsed.lines[0].words[0].text, "Fecha");
    }

    #[test]
    fn rejects_corrupt_ocr_json() {
        assert!(parse_ocr_capture("not json").is_err());
    }
}
