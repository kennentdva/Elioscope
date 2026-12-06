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

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct OcrCapture {
    pub width: u32,
    pub height: u32,
    pub lines: Vec<OcrLine>,
}

pub(crate) fn parse_ocr_capture(raw: &str) -> Result<OcrCapture, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(OcrCapture {
            width: 0,
            height: 0,
            lines: Vec::new(),
        });
    }
    let mut capture: OcrCapture = serde_json::from_str(trimmed)
        .map_err(|_| "La salida del lector OCR de Windows no tiene un formato JSON válido.")?;
    capture.lines.truncate(MAX_LINES);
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

#[cfg(test)]
mod tests {
    use super::parse_ocr_capture;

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
