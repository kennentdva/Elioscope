//! Market scan: while the player turns the Mercadillo's pages in Wakfu, a PowerShell worker
//! (`market-scan.ps1`) takes the window's picture, reads the list each time it changes and
//! settles, and every read reaches the web as a `market:page` event. Only the picture is
//! read, as with the «Leer ventana» button: nothing is sent to Wakfu.
use serde::Serialize;
use std::sync::Mutex;
use tauri::AppHandle;

/// What the worker said when it had no page to give.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ScanStatus {
    pub status: String,
    pub message: Option<String>,
}

/// One worker line: a page read, a status, or noise (`None`).
#[derive(Debug, Clone, PartialEq)]
pub enum ScanLine {
    Page(crate::ocr::OcrCapture),
    Status(ScanStatus),
}

pub fn parse_scan_line(raw: &str) -> Option<ScanLine> {
    let value: serde_json::Value = serde_json::from_str(raw.trim()).ok()?;
    if let Some(status) = value.get("status").and_then(|s| s.as_str()) {
        let message = value
            .get("message")
            .and_then(|m| m.as_str())
            .map(|m| m.chars().take(300).collect());
        return Some(ScanLine::Status(ScanStatus {
            status: status.to_string(),
            message,
        }));
    }
    let capture = crate::ocr::parse_ocr_capture(raw).ok()?;
    (!capture.lines.is_empty()).then_some(ScanLine::Page(capture))
}

static WORKER: Mutex<Option<std::process::Child>> = Mutex::new(None);

fn stop_worker() {
    let mut slot = WORKER
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if let Some(mut child) = slot.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
}

/// Starts (or restarts) the scan. True when the worker is running.
#[tauri::command]
pub fn market_scan_start(app: AppHandle) -> Result<bool, String> {
    stop_worker();
    start(app)
}

#[tauri::command]
pub fn market_scan_stop() -> bool {
    stop_worker();
    false
}

#[cfg(windows)]
fn start(app: AppHandle) -> Result<bool, String> {
    use std::io::{BufRead, BufReader};
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    use tauri::Emitter;
    let system = std::env::var_os("SystemRoot").ok_or("Windows no está disponible.")?;
    let executable =
        std::path::PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
    // The worker stops by itself when Elioscope is gone (closed or crashed): no orphan reading the window.
    let script = format!(
        "$ElioscopePid = {}\n{}\n{}",
        std::process::id(),
        include_str!("market-ocr.ps1"),
        include_str!("market-scan.ps1")
    );
    let mut child = Command::new(executable)
        .creation_flags(0x08000000)
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "No se pudo iniciar el lector de Windows.")?;
    let stdout = child
        .stdout
        .take()
        .ok_or("No se pudo leer el lector de Windows.")?;
    let id = child.id();
    *WORKER
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner) = Some(child);
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            let Ok(line) = line else { break };
            match parse_scan_line(&line) {
                Some(ScanLine::Page(capture)) => {
                    let _ = app.emit("market:page", capture);
                }
                Some(ScanLine::Status(status)) => {
                    let _ = app.emit("market:status", status);
                }
                None => {}
            }
        }
        // The worker ended on its own (not replaced by a new one): tell the web.
        let current = WORKER
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .as_ref()
            .map(|c| c.id());
        if current == Some(id) || current.is_none() {
            let _ = app.emit(
                "market:status",
                ScanStatus {
                    status: "stopped".into(),
                    message: None,
                },
            );
        }
    });
    Ok(true)
}

#[cfg(not(windows))]
fn start(_app: AppHandle) -> Result<bool, String> {
    Err("El escaneo del mercado solo funciona en Windows.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn worker_lines_are_pages_statuses_or_noise() {
        let page = r#"{"width":800,"height":600,"lines":[{"text":"Nombre Precio","words":[{"text":"Nombre","x":10,"y":5,"w":40,"h":12}]}]}"#;
        assert!(
            matches!(parse_scan_line(page), Some(ScanLine::Page(capture)) if capture.width == 800 && capture.lines.len() == 1)
        );
        assert_eq!(
            parse_scan_line(r#"{"status":"no-market"}"#),
            Some(ScanLine::Status(ScanStatus {
                status: "no-market".into(),
                message: None
            }))
        );
        assert!(
            matches!(parse_scan_line(r#"{"status":"error","message":"Abre Wakfu"}"#),
            Some(ScanLine::Status(ScanStatus { message: Some(m), .. })) if m == "Abre Wakfu")
        );
        assert_eq!(
            parse_scan_line(r#"{"width":1,"height":1,"lines":[]}"#),
            None,
            "an empty read is not a page"
        );
        assert_eq!(parse_scan_line("WARNING: noise"), None);
        assert_eq!(parse_scan_line(""), None);
    }
}
