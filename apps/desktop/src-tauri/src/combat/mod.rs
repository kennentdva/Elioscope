//! Elioscope native Rust Combat Engine (adapted from TakTik MIT, Copyright (c) 2026 Utruna).
//! Coordinates real-time local log tailing, saved fights,
//! hybrid Cloud/Local icon cache, OBS Browser Source server, and transparent click-through HUD.

pub mod fight_recap;
pub mod hud_assets;
pub mod icons;
pub mod ingame_window;
pub mod log_lang;
pub mod log_reader;
pub mod overlay_server;
pub mod saved_fights;
pub mod settings;
pub mod turn_tracker;

use serde_json::{Value, json};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU16, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};

use icons::{IconCacheStatus, IconCatalog, PackDownloadProgress};
use log_reader::{LogTail, default_wakfu_logs_dir, elioscope_data_dir, selected_wakfu_logs_dir};
use overlay_server::{HudRequest, OverlayHub};
use saved_fights::SavedFights;
use settings::{CombatSettings, SettingsStore};
use turn_tracker::{TurnTracker, log_time_ms};

const POLL_MS: u64 = 250;

fn select_log_lines(
    technical: Vec<String>,
    chat: Vec<String>,
    chat_available: bool,
) -> Vec<String> {
    if !chat_available {
        return technical;
    }
    let mut selected: Vec<_> = technical
        .into_iter()
        .filter(|line| line.contains(" - [_FL_] fightId=") || line.contains(" - [FIGHT] End fight"))
        .chain(chat.into_iter().filter(|line| {
            elioscope_core::log_parser::is_combat_log_line(line)
                || line.split_once(" - [").is_some_and(|(_, after)| {
                    ["Información (juego)] ", "Information (jeu)] ", "Game Log] "]
                        .iter()
                        .any(|prefix| after.starts_with(prefix))
                })
        }))
        .collect();
    let reference = selected
        .iter()
        .find_map(|line| log_time_ms(line))
        .unwrap_or_default();
    selected.sort_by_key(|line| {
        log_time_ms(line).map_or(i64::MAX, |clock| {
            let distance = clock - reference;
            (distance + 43_200_000).rem_euclid(86_400_000) - 43_200_000
        })
    });
    selected
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chat_damage_is_visible_without_a_roster_and_technical_mirrors_are_excluded() {
        let hit = "12:05:01,200 - [Información (combate)] Jalató: -120 PdV (Fuego)";
        let lines = select_log_lines(
            vec![
                format!("INFO {hit}"),
                "INFO 12:05:02,000 - [FIGHT] End fight".into(),
            ],
            vec![
                hit.into(),
                "12:05:01,500 - [Comercio] Chat de prueba".into(),
            ],
            true,
        );
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0], hit);
        let mut tracker = TurnTracker::new();
        for line in lines {
            tracker.process_raw_line(&line);
        }
        let icons = IconCatalog::load(std::path::PathBuf::from("unused-icons"));
        let summary = tracker.recorder.to_json(&icons, false, None);
        assert_eq!(summary["fights"][0]["totalDamage"], 0);
        assert_eq!(summary["fights"][0]["observedDamage"], 120);
    }
}

struct Core {
    tracker: TurnTracker,
    saved: SavedFights,
    settings: SettingsStore,
    tail: LogTail,
    chat_tail: LogTail,
    log_directory: Option<std::path::PathBuf>,
    recent_casts: VecDeque<Value>,
    paused: bool,
    log_available: bool,
    chat_available: bool,
}

impl Core {
    fn set_source(&mut self, directory: Option<std::path::PathBuf>) -> bool {
        if self.log_directory == directory {
            return false;
        }
        self.tail = LogTail::new(directory.as_ref().map(|path| path.join("wakfu.log")));
        self.chat_tail = LogTail::new(directory.as_ref().map(|path| path.join("wakfu_chat.log")));
        self.log_directory = directory;
        self.chat_available = self.chat_tail.exists();
        self.log_available = self.chat_available || self.tail.exists();
        self.tracker.reset();
        self.recent_casts.clear();
        true
    }
}

pub struct CombatState {
    core: Mutex<Core>,
    icons: Arc<IconCatalog>,
    pack_progress: Arc<PackDownloadProgress>,
    hub: Arc<OverlayHub>,
    overlay_port: AtomicU16,
    started: AtomicBool,
}

impl CombatState {
    pub fn new() -> Self {
        let data_dir = elioscope_data_dir();
        let icons = Arc::new(IconCatalog::load(data_dir.join("icon-cache")));
        let saved = SavedFights::open(data_dir.join("saved_fights.json"));
        let settings = SettingsStore::open(data_dir.join("combat_settings.json"));
        let directory = settings.get().log_directory.or_else(default_wakfu_logs_dir);
        let chat_tail = LogTail::new(directory.as_ref().map(|path| path.join("wakfu_chat.log")));
        let tail = LogTail::new(directory.as_ref().map(|path| path.join("wakfu.log")));
        let chat_available = chat_tail.exists();
        let log_available = chat_available || tail.exists();

        Self {
            core: Mutex::new(Core {
                tracker: TurnTracker::new(),
                saved,
                settings,
                tail,
                chat_tail,
                log_directory: directory,
                recent_casts: VecDeque::new(),
                paused: false,
                log_available,
                chat_available,
            }),
            icons,
            pack_progress: Arc::new(PackDownloadProgress::default()),
            hub: Arc::new(OverlayHub::default()),
            overlay_port: AtomicU16::new(0),
            started: AtomicBool::new(false),
        }
    }

    pub fn overlay_port(&self) -> u16 {
        self.overlay_port.load(Ordering::Relaxed)
    }

    pub fn settings(&self) -> CombatSettings {
        self.core
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .settings
            .get()
    }

    pub fn save_hud_position(&self, x: i32, y: i32) {
        self.core
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .settings
            .set_position(x, y);
    }

    pub fn apply_settings_from_tray(
        &self,
        app: &AppHandle,
        next: CombatSettings,
    ) -> Result<Value, String> {
        let prev_hud = self.settings().hud_enabled;
        let updated = self
            .core
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .settings
            .update(next);

        self.hub.set_obs_enabled(updated.obs_enabled);
        self.hub.broadcast_config(&updated);
        self.push_overlay_snapshot();

        if updated.hud_enabled && !prev_hud {
            ingame_window::open(app)?;
        } else if !updated.hud_enabled && prev_hud {
            ingame_window::close(app);
        }

        let snap = self.full_state_json();
        let _ = app.emit("combat:update", snap.clone());
        Ok(snap)
    }

    fn local_base(&self) -> Option<String> {
        let port = self.overlay_port();
        (port > 0).then(|| format!("http://127.0.0.1:{port}"))
    }

    pub fn full_state_json(&self) -> Value {
        let core = self.core.lock().unwrap_or_else(PoisonError::into_inner);
        let cfg = core.settings.get();
        let prefer_local = cfg.icon_mode == "local";
        let local_base = self.local_base();
        let mut recap =
            core.tracker
                .recorder
                .to_json(&self.icons, prefer_local, local_base.as_deref());
        core.saved.merge_into(&mut recap);
        let port = self.overlay_port();
        let obs_url = if port > 0 {
            Some(format!("http://127.0.0.1:{port}/"))
        } else {
            None
        };
        let (turn_owner, turn_damage) = match core.tracker.current_turn_owner() {
            Some((owner, _, dmg)) => (Some(owner.to_string()), dmg),
            None => (None, 0),
        };
        json!({
            "fights": recap["fights"],
            "paused": core.paused,
            "logAvailable": core.log_available,
            "logSource": if core.chat_available { "wakfu_chat.log" } else { "wakfu.log" },
            "logPath": core.log_directory,
            "turnOwner": turn_owner,
            "turnDamage": turn_damage,
            "settings": cfg,
            "obsUrl": obs_url,
            "obsClients": self.hub.obs_client_count(),
            "iconStatus": self.icons.status(&cfg.icon_mode, &self.pack_progress),
        })
    }

    pub fn hud_activity_state(&self) -> (bool, Option<i64>) {
        self.core
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .tracker
            .recorder
            .hud_activity_state()
    }

    pub fn broadcast_hud_hover(&self, index: Option<usize>) {
        self.hub.broadcast_hover(index);
    }

    fn push_overlay_snapshot(&self) {
        let core = self.core.lock().unwrap_or_else(PoisonError::into_inner);
        let cfg = core.settings.get();
        let prefer_local = cfg.icon_mode == "local";
        let local_base = self.local_base();
        let recap = core
            .tracker
            .recorder
            .to_json(&self.icons, prefer_local, local_base.as_deref());
        let latest = recap["fights"]
            .as_array()
            .and_then(|arr| arr.first())
            .cloned();
        let (turn_owner, turn_damage, turn_heal, turn_armor, turn_active) = match core
            .tracker
            .display_turn_state()
        {
            Some((owner, _, dmg, heal, armor, active)) => (Some(owner), dmg, heal, armor, active),
            None => (None, 0, 0, 0, false),
        };
        let casts: Vec<Value> = core.recent_casts.iter().cloned().collect();
        drop(core);

        self.hub.broadcast_snapshot(&json!({
            "fight": latest,
            "turnOwner": turn_owner,
            "turnDamage": turn_damage,
            "turnHeal": turn_heal,
            "turnArmor": turn_armor,
            "turnActive": turn_active,
            "recentCasts": casts,
        }));
    }

    pub fn start_background(&self, app: AppHandle) {
        if self.started.swap(true, Ordering::SeqCst) {
            return;
        }
        let initial_settings = self.settings();
        self.hub.set_obs_enabled(initial_settings.obs_enabled);
        self.hub.broadcast_config(&initial_settings);

        let app_for_server = app.clone();
        let hub = Arc::clone(&self.hub);
        let icons = Arc::clone(&self.icons);
        let preferred_port = initial_settings.obs_port;

        tauri::async_runtime::spawn(async move {
            let app_hud = app_for_server.clone();
            let hud_handler = Arc::new(move |req: HudRequest| match req {
                HudRequest::ControlsRect(rect) => ingame_window::set_controls_rect(rect),
                HudRequest::ComboRect(rect) => ingame_window::set_combo_rect(rect),
                HudRequest::Size { width, height } => ingame_window::fit(&app_hud, width, height),
                HudRequest::Drag => ingame_window::start_drag(&app_hud),
                HudRequest::Recap => {
                    ingame_window::focus_main_window(&app_hud);
                    let _ = app_hud.emit("combat:focus-tab", ());
                }
                HudRequest::CounterMode(mode) => {
                    let state = app_hud.state::<CombatState>();
                    let mut next = state.settings();
                    next.counter_mode = if mode == "turn" {
                        "turn".into()
                    } else {
                        "fight".into()
                    };
                    let updated = state
                        .core
                        .lock()
                        .unwrap_or_else(PoisonError::into_inner)
                        .settings
                        .update(next);
                    state.hub.broadcast_config(&updated);
                    let _ = app_hud.emit("combat:update", state.full_state_json());
                }
                HudRequest::Preset(preset) => {
                    let state = app_hud.state::<CombatState>();
                    let mut next = state.settings();
                    next.apply_preset(&preset);
                    let updated = state
                        .core
                        .lock()
                        .unwrap_or_else(PoisonError::into_inner)
                        .settings
                        .update(next);
                    state.hub.broadcast_config(&updated);
                    let _ = app_hud.emit("combat:update", state.full_state_json());
                }
            });

            if let Ok(port) =
                overlay_server::start_server(preferred_port, hub, icons, hud_handler).await
            {
                let state = app_for_server.state::<CombatState>();
                state.overlay_port.store(port, Ordering::Relaxed);
                if state.settings().hud_enabled {
                    let _ = ingame_window::open(&app_for_server);
                }
                state.push_overlay_snapshot();
                let _ = app_for_server.emit("combat:update", state.full_state_json());
            }
        });

        // Follow only lines appended after launch. The technical log supplies
        // roster markers and the chat file supplies messages when available.
        let app_for_tail = app.clone();
        tauri::async_runtime::spawn(async move {
            let mut next_detection = std::time::Instant::now();
            loop {
                let mut should_emit = false;
                let mut new_casts: Vec<Value> = Vec::new();
                {
                    let state = app_for_tail.state::<CombatState>();
                    let local_base = state.local_base();
                    let mut core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
                    if std::time::Instant::now() >= next_detection {
                        next_detection = std::time::Instant::now() + Duration::from_secs(2);
                        let directory = core
                            .settings
                            .get()
                            .log_directory
                            .or_else(default_wakfu_logs_dir);
                        should_emit |= core.set_source(directory);
                    }
                    let chat_available = core.chat_tail.exists();
                    let available = chat_available || core.tail.exists();
                    should_emit |=
                        available != core.log_available || chat_available != core.chat_available;
                    core.log_available = available;
                    core.chat_available = chat_available;
                    if !core.paused && core.log_available {
                        let prefer_local = core.settings.get().icon_mode == "local";
                        let (technical, _) = core.tail.poll_lines();
                        let (chat, _) = core.chat_tail.poll_lines();
                        let lines = select_log_lines(technical, chat, chat_available);
                        for line in &lines {
                            if let Some(cast) = core.tracker.process_raw_line(line) {
                                let icon_url = state
                                    .icons
                                    .spell_icon_url(
                                        cast.breed_id,
                                        &cast.spell,
                                        prefer_local,
                                        local_base.as_deref(),
                                    )
                                    .or_else(|| {
                                        cast.summoning_spell.as_deref().and_then(|s| {
                                            state.icons.spell_icon_url(
                                                cast.breed_id,
                                                s,
                                                prefer_local,
                                                local_base.as_deref(),
                                            )
                                        })
                                    });
                                let payload = json!({
                                    "fighter": cast.fighter,
                                    "spell": cast.spell,
                                    "crit": cast.crit,
                                    "turnId": cast.turn_id,
                                    "icon": icon_url,
                                    "description": state.icons.spell_description(&cast.spell),
                                });
                                if core.recent_casts.len() >= 16 {
                                    core.recent_casts.pop_front();
                                }
                                core.recent_casts.push_back(payload.clone());
                                new_casts.push(payload);
                            }
                        }
                        if core.tracker.recorder.take_changed() || !new_casts.is_empty() {
                            should_emit = true;
                        }
                    }
                }

                if should_emit {
                    let state = app_for_tail.state::<CombatState>();
                    for cast in &new_casts {
                        state.hub.broadcast_cast(cast);
                    }
                    state.push_overlay_snapshot();
                    let _ = app_for_tail.emit("combat:update", state.full_state_json());
                }
                tokio::time::sleep(Duration::from_millis(POLL_MS)).await;
            }
        });
    }
}

#[tauri::command]
pub async fn combat_get_state(state: State<'_, CombatState>) -> Result<Value, String> {
    Ok(state.full_state_json())
}

#[tauri::command]
pub async fn combat_set_log_location(
    app: AppHandle,
    state: State<'_, CombatState>,
    location: Option<String>,
) -> Result<Value, String> {
    let choice = location
        .as_deref()
        .map(|input| selected_wakfu_logs_dir(std::path::Path::new(input.trim().trim_matches('"'))))
        .transpose()?;
    let directory = choice.clone().or_else(default_wakfu_logs_dir);
    {
        let mut core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
        core.settings.set_log_directory(choice)?;
        core.set_source(directory);
    }
    state.push_overlay_snapshot();
    let snapshot = state.full_state_json();
    let _ = app.emit("combat:update", snapshot.clone());
    Ok(snapshot)
}

#[tauri::command]
pub async fn combat_set_paused(
    app: AppHandle,
    state: State<'_, CombatState>,
    paused: bool,
) -> Result<Value, String> {
    {
        let mut core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
        core.paused = paused;
    }
    let snap = state.full_state_json();
    let _ = app.emit("combat:update", snap.clone());
    Ok(snap)
}

#[tauri::command]
pub async fn combat_reset_session(
    app: AppHandle,
    state: State<'_, CombatState>,
) -> Result<Value, String> {
    {
        let mut core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
        core.tracker.reset();
        core.recent_casts.clear();
        core.tail.seek_to_end();
        core.chat_tail.seek_to_end();
    }
    state.hub.clear_casts();
    state.push_overlay_snapshot();
    let snap = state.full_state_json();
    let _ = app.emit("combat:update", snap.clone());
    Ok(snap)
}

#[tauri::command]
pub async fn combat_save_fight(
    app: AppHandle,
    state: State<'_, CombatState>,
    fight_id: u64,
) -> Result<Value, String> {
    {
        let mut core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
        let cfg = core.settings.get();
        let recap = core.tracker.recorder.to_json(
            &state.icons,
            cfg.icon_mode == "local",
            state.local_base().as_deref(),
        );
        let fight = recap["fights"]
            .as_array()
            .and_then(|arr| {
                arr.iter()
                    .find(|f| f.get("id").and_then(Value::as_u64) == Some(fight_id))
            })
            .cloned()
            .ok_or_else(|| "No se encontró el combate para guardar.".to_string())?;
        core.saved.save(&fight)?;
    }
    let snap = state.full_state_json();
    let _ = app.emit("combat:update", snap.clone());
    Ok(snap)
}

#[tauri::command]
pub async fn combat_delete_fight(
    app: AppHandle,
    state: State<'_, CombatState>,
    id: String,
) -> Result<Value, String> {
    {
        let mut core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(rest) = id.strip_prefix("saved-") {
            if let Ok(saved_id) = rest.parse::<u64>() {
                core.saved.delete(saved_id);
            }
        } else if let Ok(session_id) = id.parse::<u64>() {
            if let Some(saved_id) = core.saved.saved_id_of(session_id) {
                core.saved.delete(saved_id);
            }
            core.tracker.recorder.delete(session_id);
        }
    }
    state.push_overlay_snapshot();
    let snap = state.full_state_json();
    let _ = app.emit("combat:update", snap.clone());
    Ok(snap)
}

// Async: creating a WebviewWindow from a sync Tauri command deadlocks WebView2 on Windows!
#[tauri::command]
pub async fn combat_update_settings(
    app: AppHandle,
    state: State<'_, CombatState>,
    next: CombatSettings,
) -> Result<Value, String> {
    let prev_hud = state.settings().hud_enabled;
    let updated = state
        .core
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .settings
        .update(next);

    state.hub.set_obs_enabled(updated.obs_enabled);
    state.hub.broadcast_config(&updated);
    state.push_overlay_snapshot();

    if updated.hud_enabled
        && (!prev_hud
            || app
                .get_webview_window(ingame_window::INGAME_WINDOW)
                .is_none())
    {
        ingame_window::open(&app)?;
    } else if !updated.hud_enabled && prev_hud {
        ingame_window::close(&app);
    }

    let snap = state.full_state_json();
    let _ = app.emit("combat:update", snap.clone());
    Ok(snap)
}

#[tauri::command]
pub async fn combat_apply_hud_preset(
    app: AppHandle,
    state: State<'_, CombatState>,
    preset: String,
) -> Result<Value, String> {
    let mut next = state.settings();
    next.apply_preset(&preset);
    let updated = state
        .core
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .settings
        .update(next);
    state.hub.broadcast_config(&updated);
    let snap = state.full_state_json();
    let _ = app.emit("combat:update", snap.clone());
    Ok(snap)
}

#[tauri::command]
pub async fn combat_download_icon_pack(
    state: State<'_, CombatState>,
) -> Result<IconCacheStatus, String> {
    state
        .icons
        .spawn_download_pack(Arc::clone(&state.pack_progress))?;
    let mode = state.settings().icon_mode;
    Ok(state.icons.status(&mode, &state.pack_progress))
}

#[tauri::command]
pub async fn combat_icon_cache_status(
    state: State<'_, CombatState>,
) -> Result<IconCacheStatus, String> {
    let mode = state.settings().icon_mode;
    Ok(state.icons.status(&mode, &state.pack_progress))
}

#[tauri::command]
pub async fn combat_parse_manual_log(
    state: State<'_, CombatState>,
    text: String,
) -> Result<Value, String> {
    let mut tracker = TurnTracker::new();
    for line in text.lines() {
        tracker.process_raw_line(line);
    }
    let cfg = state.settings();
    Ok(tracker.recorder.to_json(
        &state.icons,
        cfg.icon_mode == "local",
        state.local_base().as_deref(),
    ))
}
