#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use elioscope_core::{
    log_parser::is_combat_or_reward_log_line, market_ledger::Record, market_log::sale_notices,
};
use serde::Serialize;
use std::{fs::File, io::Read};

const MAX_BYTES: u64 = 25_000_000;
mod combat;
mod launch;
mod links;
mod market_scan;
mod ocr;
mod reader;
mod shell;
mod updater;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct FighterRosterEntry {
    pub name: String,
    pub breed_id: u32,
    pub is_ai: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CombatLogDelta {
    pub text: String,
    pub next_offset: u64,
    pub rotated: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LiveCombatSnapshot {
    pub text: String,
    pub chat_offset: u64,
    pub tech_offset: u64,
    pub rotated: bool,
    pub roster: Vec<FighterRosterEntry>,
    pub log_available: bool,
}

fn read_log_file(filename: &str) -> Result<Vec<u8>, String> {
    let local = combat::log_reader::elioscope_data_dir().join("combat_settings.json");
    let path = combat::settings::SettingsStore::open(local).get().log_directory
        .or_else(combat::log_reader::default_wakfu_logs_dir)
        .ok_or("Falta la carpeta de datos de Windows.")?.join(filename);
    let file = File::open(path)
        .map_err(|_| format!("No se pudo abrir {filename} en la carpeta de Ankama Launcher."))?;
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| format!("No se pudo leer {filename}."))?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err(format!("{filename} supera 25 MB."));
    }
    Ok(bytes)
}

fn read_chat_log() -> Result<Vec<u8>, String> {
    read_log_file("wakfu_chat.log")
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

/// Parses `[_FL_] fightId=... <Name> breed : <id> ... isControlledByAI=<true|false>` lines from `wakfu.log`.
fn parse_tech_roster_line(line: &str) -> Option<FighterRosterEntry> {
    let (_, after_fl) = line.split_once("[_FL_]")?;
    let (_, after_fight_id) = after_fl.trim_start().split_once("fightId=")?;
    let (_, rest) = after_fight_id.split_once(' ')?;
    let (name_raw, after_breed) = rest.split_once(" breed")?;
    let name = name_raw.trim();
    if name.is_empty() || name.len() > 160 {
        return None;
    }
    let after_colon = after_breed.trim_start().strip_prefix(':')?.trim_start();
    let breed_digits: String = after_colon
        .chars()
        .take_while(|c| c.is_ascii_digit())
        .collect();
    let breed_id: u32 = breed_digits.parse().ok()?;
    let (_, ai_rest) = after_colon.split_once("isControlledByAI=")?;
    let is_ai = if ai_rest.starts_with("true") {
        true
    } else if ai_rest.starts_with("false") {
        false
    } else {
        return None;
    };
    Some(FighterRosterEntry {
        name: name.to_owned(),
        breed_id,
        is_ai,
    })
}

fn extract_roster_delta(bytes: &[u8], offset: Option<u64>) -> (Vec<FighterRosterEntry>, u64) {
    let complete = complete_line_end(bytes);
    let start = match offset {
        None => 0,
        Some(pos) if pos > bytes.len() as u64 => 0,
        Some(pos) => pos as usize,
    };
    if start >= complete {
        return (Vec::new(), complete as u64);
    }
    let mut roster = Vec::new();
    for line in bytes[start..complete].split_inclusive(|&byte| byte == b'\n') {
        let Ok(text) = std::str::from_utf8(line) else {
            continue;
        };
        if let Some(entry) = parse_tech_roster_line(text.trim_end_matches(['\r', '\n'])) {
            roster.push(entry);
        }
    }
    (roster, complete as u64)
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

/// Automatically bootstraps the live combat feed from the active Wakfu logs (zero clicks required).
#[tauri::command]
async fn read_live_combat_bootstrap() -> Result<LiveCombatSnapshot, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let Ok(chat_bytes) = read_chat_log() else {
            return Ok(LiveCombatSnapshot {
                text: String::new(),
                chat_offset: 0,
                tech_offset: 0,
                rotated: false,
                roster: Vec::new(),
                log_available: false,
            });
        };
        let chat_offset = complete_line_end(&chat_bytes) as u64;
        let text = extract_combat_lines(&chat_bytes);
        let (roster, tech_offset) = match read_log_file("wakfu.log") {
            Ok(tech_bytes) => extract_roster_delta(&tech_bytes, None),
            Err(_) => (Vec::new(), 0),
        };
        Ok(LiveCombatSnapshot {
            text,
            chat_offset,
            tech_offset,
            rotated: false,
            roster,
            log_available: true,
        })
    })
    .await
    .map_err(|_| "Se interrumpió la lectura inicial del registro.")?
}

/// Incremental tick for both `wakfu_chat.log` and `wakfu.log` fighter roster.
#[tauri::command]
async fn read_live_combat_tick(
    chat_offset: u64,
    tech_offset: u64,
) -> Result<LiveCombatSnapshot, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Ok(chat_bytes) = read_chat_log() else {
            return Ok(LiveCombatSnapshot {
                text: String::new(),
                chat_offset,
                tech_offset,
                rotated: false,
                roster: Vec::new(),
                log_available: false,
            });
        };
        let delta = extract_combat_delta(&chat_bytes, Some(chat_offset));
        let (roster, next_tech_offset) = match read_log_file("wakfu.log") {
            Ok(tech_bytes) => extract_roster_delta(&tech_bytes, Some(tech_offset)),
            Err(_) => (Vec::new(), tech_offset),
        };
        Ok(LiveCombatSnapshot {
            text: delta.text,
            chat_offset: delta.next_offset,
            tech_offset: next_tech_offset,
            rotated: delta.rotated,
            roster,
            log_available: true,
        })
    })
    .await
    .map_err(|_| "Se interrumpió la actualización en vivo del registro.")?
}

#[tauri::command]
fn set_always_on_top(window: tauri::Window, enabled: bool) -> Result<bool, String> {
    window
        .set_always_on_top(enabled)
        .map_err(|_| "No se pudo cambiar el estado de ventana siempre encima.")?;
    Ok(enabled)
}

#[tauri::command]
fn app_restart(app: tauri::AppHandle) {
    combat::ingame_window::close(&app);
    app.restart();
}

#[tauri::command]
fn hide_to_tray(window: tauri::Window) -> Result<(), String> {
    window
        .hide()
        .map_err(|_| "No se pudo ocultar Elioscope en la bandeja del sistema.".to_string())
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    use tauri::Manager;

    let open_item = MenuItem::with_id(app, "tray_open", "Abrir Elioscope", true, None::<&str>)?;
    let hide_item = MenuItem::with_id(
        app,
        "tray_hide",
        "Ocultar en segundo plano",
        true,
        None::<&str>,
    )?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let hud_item = MenuItem::with_id(
        app,
        "tray_toggle_hud",
        "Mostrar / ocultar HUD sobre Wakfu",
        true,
        None::<&str>,
    )?;
    let update_item = MenuItem::with_id(
        app,
        "tray_check_update",
        "Buscar actualizaciones",
        true,
        None::<&str>,
    )?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let restart_item = MenuItem::with_id(app, "tray_restart", "Reiniciar Elioscope", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "tray_quit", "Salir de Elioscope", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &open_item,
            &hide_item,
            &sep1,
            &hud_item,
            &update_item,
            &sep2,
            &restart_item,
            &quit_item,
        ],
    )?;

    let mut builder = TrayIconBuilder::with_id("elioscope-tray")
        .tooltip("Elioscope · Wakfu")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "tray_open" => combat::ingame_window::focus_main_window(app),
            "tray_hide" => {
                if let Some(main) = app.get_webview_window("main") {
                    let _ = main.hide();
                }
            }
            "tray_toggle_hud" => {
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let state = handle.state::<combat::CombatState>();
                    let mut next = state.settings();
                    next.hud_enabled = !next.hud_enabled;
                    let _ = state.apply_settings_from_tray(&handle, next);
                });
            }
            "tray_check_update" => {
                combat::ingame_window::focus_main_window(app);
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = updater::perform_check(&handle, true).await;
                });
            }
            "tray_restart" => {
                combat::ingame_window::close(app);
                app.restart();
            }
            "tray_quit" => {
                combat::ingame_window::close(app);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(main) = app.get_webview_window("main") {
                    let visible = main.is_visible().unwrap_or(false);
                    if visible {
                        let _ = main.hide();
                    } else {
                        combat::ingame_window::focus_main_window(app);
                    }
                }
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }
    let _ = builder.build(app)?;
    Ok(())
}

fn main() {
    use tauri::{Manager, WindowEvent};
    let builder = tauri::Builder::default()
        // One Elioscope per PC: a second launch (shortcut, autostart, update relaunch)
        // would open a second HUD and read the same log twice. It brings this one forward.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            combat::ingame_window::focus_main_window(app);
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(combat::CombatState::new())
        .setup(|app| {
            let version = app.package_info().version.to_string();
            app.manage(updater::UpdaterState::new(version));
            let state = app.state::<combat::CombatState>();
            state.start_background(app.handle().clone());
            let _ = setup_tray(app);
            app.manage(shell::ShellState::new(app.handle()));
            // The main window starts as the orb, where it was left last time.
            let _ = shell::apply(app.handle(), "orb", true);
            shell::spawn_orb_follow(app.handle().clone());
            reader::init(app.handle());
            app.manage(launch::LaunchState::new(app.handle()));
            // Started by Windows at login (only if the player chose it): wait hidden for Wakfu.
            let with_windows = std::env::args().any(|arg| arg == launch::WATCH_ARG);
            launch::start(app.handle(), with_windows);
            // Checks at start and every few hours; installs on its own only if the player allows it.
            launch::spawn_update_loop(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::Moved(_) = event {
                    shell::schedule_remember(window.app_handle());
                }
                if let WindowEvent::CloseRequested { api, .. } = event {
                    let state = window.state::<combat::CombatState>();
                    if state.settings().hud_enabled {
                        // Keep running in system tray so the in-game HUD stays alive over Wakfu.
                        api.prevent_close();
                        let _ = window.hide();
                    } else {
                        combat::ingame_window::close(window.app_handle());
                        window.app_handle().exit(0);
                    }
                }
            }
        });
    #[cfg(windows)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        preview_market_log,
        read_active_combat_log,
        read_combat_log_delta,
        read_live_combat_bootstrap,
        read_live_combat_tick,
        set_always_on_top,
        hide_to_tray,
        app_restart,
        shell::shell_mode,
        shell::shell_get_mode,
        shell::shell_toggle_fullscreen,
        reader::reader_enabled,
        reader::reader_set_enabled,
        updater::updater_get_status,
        updater::updater_check,
        launch::launch_get,
        launch::launch_set,
        launch::launch_take_update_notice,
            links::open_dungeon_guide,
            links::open_dungeon_window,
            links::close_dungeon_window,
        updater::updater_install_and_restart,
        combat::combat_get_state,
        combat::combat_get_diagnostics,
        combat::combat_set_log_location,
        combat::combat_set_paused,
        combat::combat_reset_session,
        combat::combat_reset_farm,
        combat::combat_reader_toast,
        combat::combat_save_fight,
        combat::combat_delete_fight,
        combat::combat_update_settings,
        combat::combat_apply_hud_preset,
        combat::combat_reset_hud_size,
        combat::combat_set_character_sex,
        combat::combat_set_combo,
        combat::combat_download_icon_pack,
        combat::combat_icon_cache_status,
        combat::combat_portrait_base,
        combat::game_quest_texts,
        combat::game_tips,
        combat::game_translate_search,
        combat::game_state_texts,
        combat::wakfu_theme::wakfu_themes,
        combat::combat_parse_manual_log,
        ocr::review_market_window,
        ocr::capture_wakfu_window,
        market_scan::market_scan_start,
        market_scan::market_scan_stop
    ]);
    #[cfg(not(windows))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        preview_market_log,
        read_active_combat_log,
        read_combat_log_delta,
        read_live_combat_bootstrap,
        read_live_combat_tick,
        set_always_on_top,
        hide_to_tray,
        app_restart,
        shell::shell_mode,
        shell::shell_get_mode,
        shell::shell_toggle_fullscreen,
        reader::reader_enabled,
        reader::reader_set_enabled,
        updater::updater_get_status,
        updater::updater_check,
        launch::launch_get,
        launch::launch_set,
        launch::launch_take_update_notice,
            links::open_dungeon_guide,
            links::open_dungeon_window,
            links::close_dungeon_window,
        updater::updater_install_and_restart,
        combat::combat_get_state,
        combat::combat_get_diagnostics,
        combat::combat_set_log_location,
        combat::combat_set_paused,
        combat::combat_reset_session,
        combat::combat_reset_farm,
        combat::combat_reader_toast,
        combat::combat_save_fight,
        combat::combat_delete_fight,
        combat::combat_update_settings,
        combat::combat_apply_hud_preset,
        combat::combat_reset_hud_size,
        combat::combat_set_character_sex,
        combat::combat_set_combo,
        combat::combat_download_icon_pack,
        combat::combat_icon_cache_status,
        combat::combat_portrait_base,
        combat::game_quest_texts,
        combat::game_tips,
        combat::game_translate_search,
        combat::game_state_texts,
        combat::wakfu_theme::wakfu_themes,
        combat::combat_parse_manual_log,
        market_scan::market_scan_start,
        market_scan::market_scan_stop
    ]);
    builder
        .run(tauri::generate_context!())
        .expect("No se pudo iniciar Elioscope");
}

#[cfg(test)]
mod tests {
    use super::{extract_combat_delta, extract_combat_lines, parse_tech_roster_line};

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
        let initial =
            "12:05:07,038 - [Información (combate)] Ada lanza el hechizo Flujo.\n".as_bytes();
        let start = extract_combat_delta(initial, None);
        assert_eq!(start.text, "");
        assert_eq!(start.next_offset, initial.len() as u64);
        assert!(!start.rotated);

        let mut appended = initial.to_vec();
        appended.extend_from_slice(b"12:05:08,000 - [Comercio] vendo pan\n");
        appended.extend_from_slice(
            "12:05:09,000 - [Información (combate)] Jalató: -90 PdV (fuego)\n".as_bytes(),
        );
        appended
            .extend_from_slice("12:05:10,000 - [Información (combate)] linea sin terminar".as_bytes());

        let next = extract_combat_delta(&appended, Some(start.next_offset));
        assert_eq!(
            next.text,
            "12:05:09,000 - [Información (combate)] Jalató: -90 PdV (fuego)\n"
        );
        assert!(!next.rotated);

        let rotated_bytes =
            "12:10:00,000 - [Información (combate)] Jalató: -50 PdV (aire)\n".as_bytes();
        let after_rotation = extract_combat_delta(rotated_bytes, Some(next.next_offset));
        assert!(after_rotation.rotated);
        assert_eq!(
            after_rotation.text,
            "12:10:00,000 - [Información (combate)] Jalató: -50 PdV (aire)\n"
        );
        assert_eq!(after_rotation.next_offset, rotated_bytes.len() as u64);
    }

    #[test]
    fn extracts_fighter_breed_and_ai_flag_from_wakfu_tech_log() {
        let player = parse_tech_roster_line(
            "INFO 14:10:00,100 [_FL_] fightId=9912 Ada breed : 8 [1234] isControlledByAI=false",
        )
        .unwrap();
        assert_eq!(player.name, "Ada");
        assert_eq!(player.breed_id, 8);
        assert!(!player.is_ai);

        let mob = parse_tech_roster_line(
            "INFO 14:10:00,110 [_FL_] fightId=9912 Jalató Real breed : 550 [9999] isControlledByAI=true",
        )
        .unwrap();
        assert_eq!(mob.name, "Jalató Real");
        assert_eq!(mob.breed_id, 550);
        assert!(mob.is_ai);
    }
}
