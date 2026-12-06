#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use elioscope_core::{
    log_parser::is_combat_log_line, market_ledger::Record, market_log::sale_notices,
};
use std::{fs::File, io::Read, path::PathBuf};

const MAX_BYTES: u64 = 25_000_000;
#[cfg(windows)]
mod ocr;

fn read_chat_log() -> Result<Vec<u8>, String> {
    let root = std::env::var_os("APPDATA").ok_or("Falta la carpeta de datos de Windows.")?;
    let log = PathBuf::from(root).join("zaap/gamesLogs/wakfu/logs/wakfu_chat.log");
    let file = File::open(log)
        .map_err(|_| "No se pudo abrir wakfu_chat.log en la carpeta de Ankama Launcher.")?;
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "No se pudo leer el registro.")?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err("El registro supera 25 MB.".into());
    }
    Ok(bytes)
}

#[tauri::command]
async fn preview_market_log(midnight: u64) -> Result<Vec<Record>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        sale_notices(&read_chat_log()?, midnight).map_err(str::to_owned)
    })
    .await
    .map_err(|_| "Se interrumpió la lectura del registro.")?
}

fn extract_combat_lines(bytes: &[u8]) -> String {
    let complete = bytes
        .iter()
        .rposition(|byte| *byte == b'\n')
        .map_or(0, |last| last + 1);
    let mut combat = String::new();
    for line in bytes[..complete].split_inclusive(|&byte| byte == b'\n') {
        let Ok(text) = std::str::from_utf8(line) else {
            continue;
        };
        if is_combat_log_line(text.trim_end_matches(['\r', '\n'])) {
            combat.push_str(text);
        }
    }
    combat
}

#[tauri::command]
async fn read_active_combat_log() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| Ok(extract_combat_lines(&read_chat_log()?)))
        .await
        .map_err(|_| "Se interrumpió la lectura del registro.")?
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        preview_market_log,
        read_active_combat_log,
        ocr::review_market_window
    ]);
    #[cfg(not(windows))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        preview_market_log,
        read_active_combat_log
    ]);
    builder
        .run(tauri::generate_context!())
        .expect("No se pudo iniciar Elioscope");
}

#[cfg(test)]
mod tests {
    use super::extract_combat_lines;

    #[test]
    fn skips_invalid_utf8_and_incomplete_trailing_lines_while_keeping_combat() {
        let mut raw = Vec::new();
        raw.extend_from_slice(b"12:05:06,000 - [Comercio] corrupto \xff\xfe\n");
        raw.extend_from_slice(
            "12:05:07,038 - [Información (combate)] Ada lanza el hechizo Flujo.\r\n".as_bytes(),
        );
        raw.extend_from_slice(
            "12:05:08,100 - [Información (combate)] Jalató: -120 PdV (fuego)".as_bytes(),
        );
        assert_eq!(
            extract_combat_lines(&raw),
            "12:05:07,038 - [Información (combate)] Ada lanza el hechizo Flujo.\r\n"
        );
    }
}
