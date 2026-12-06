#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use elioscope_core::{
    log_parser::is_combat_or_reward_log_line, market_ledger::Record, market_log::sale_notices,
};
use serde::Serialize;
use std::{fs::File, io::Read, path::PathBuf};

const MAX_BYTES: u64 = 25_000_000;
#[cfg(windows)]
mod ocr;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CombatLogDelta {
    pub text: String,
    pub next_offset: u64,
    pub rotated: bool,
}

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

fn complete_line_end(bytes: &[u8]) -> usize {
    bytes
        .iter()
        .rposition(|byte| *byte == b'\n')
        .map_or(0, |last| last + 1)
}

fn extract_combat_lines(bytes: &[u8]) -> String {
    let complete = complete_line_end(bytes);
    let mut combat = String::new();
    for line in bytes[..complete].split_inclusive(|&byte| byte == b'\n') {
        let Ok(text) = std::str::from_utf8(line) else {
            continue;
        };
        if is_combat_or_reward_log_line(text.trim_end_matches(['\r', '\n'])) {
            combat.push_str(text);
        }
    }
    combat
}

fn extract_combat_delta(bytes: &[u8], offset: Option<u64>) -> CombatLogDelta {
    let complete = complete_line_end(bytes);
    let Some(requested) = offset else {
        return CombatLogDelta {
            text: String::new(),
            next_offset: complete as u64,
            rotated: false,
        };
    };
    let (start, rotated) = if requested > bytes.len() as u64 {
        (0, true)
    } else {
        (requested as usize, false)
    };
    if start >= complete {
        return CombatLogDelta {
            text: String::new(),
            next_offset: complete as u64,
            rotated,
        };
    }
    CombatLogDelta {
        text: extract_combat_lines(&bytes[start..complete]),
        next_offset: complete as u64,
        rotated,
    }
}

#[tauri::command]
async fn read_active_combat_log() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| Ok(extract_combat_lines(&read_chat_log()?)))
        .await
        .map_err(|_| "Se interrumpió la lectura del registro.")?
}

#[tauri::command]
async fn read_combat_log_delta(offset: Option<u64>) -> Result<CombatLogDelta, String> {
    tauri::async_runtime::spawn_blocking(move || Ok(extract_combat_delta(&read_chat_log()?, offset)))
        .await
        .map_err(|_| "Se interrumpió la lectura incremental del registro.")?
}

#[tauri::command]
fn set_always_on_top(window: tauri::Window, enabled: bool) -> Result<bool, String> {
    window
        .set_always_on_top(enabled)
        .map_err(|_| "No se pudo cambiar el estado de ventana siempre encima.")?;
    Ok(enabled)
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        preview_market_log,
        read_active_combat_log,
        read_combat_log_delta,
        set_always_on_top,
        ocr::review_market_window
    ]);
    #[cfg(not(windows))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        preview_market_log,
        read_active_combat_log,
        read_combat_log_delta,
        set_always_on_top
    ]);
    builder
        .run(tauri::generate_context!())
        .expect("No se pudo iniciar Elioscope");
}

#[cfg(test)]
mod tests {
    use super::{extract_combat_delta, extract_combat_lines};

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

    #[test]
    fn incremental_delta_seeks_appends_and_handles_log_rotation() {
        let initial = "12:05:07,038 - [Información (combate)] Ada lanza el hechizo Flujo.\n".as_bytes();
        let start = extract_combat_delta(initial, None);
        assert_eq!(start.text, "");
        assert_eq!(start.next_offset, initial.len() as u64);
        assert!(!start.rotated);

        let mut appended = initial.to_vec();
        appended.extend_from_slice(b"12:05:08,000 - [Comercio] vendo pan\n");
        appended.extend_from_slice("12:05:09,000 - [Información (combate)] Jalató: -90 PdV (fuego)\n".as_bytes());
        appended.extend_from_slice("12:05:10,000 - [Información (combate)] linea sin terminar".as_bytes());

        let next = extract_combat_delta(&appended, Some(start.next_offset));
        assert_eq!(
            next.text,
            "12:05:09,000 - [Información (combate)] Jalató: -90 PdV (fuego)\n"
        );
        assert!(!next.rotated);

        // Simulated log rotation (shorter file than previous offset)
        let rotated_bytes = "12:10:00,000 - [Información (combate)] Jalató: -50 PdV (aire)\n".as_bytes();
        let after_rotation = extract_combat_delta(rotated_bytes, Some(next.next_offset));
        assert!(after_rotation.rotated);
        assert_eq!(
            after_rotation.text,
            "12:10:00,000 - [Información (combate)] Jalató: -50 PdV (aire)\n"
        );
        assert_eq!(after_rotation.next_offset, rotated_bytes.len() as u64);
    }
}
