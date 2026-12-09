//! Launching with Wakfu and updating on its own (docs/plan-arranque-y-actualizaciones.md).
//!
//! - «Abrirse con Wakfu»: Elioscope starts with Windows hidden (only if the player turns it on)
//!   and shows itself when a Wakfu client appears; when the last client closes it hides again.
//!   Wakfu is only seen in the process list (executable path), never touched.
//! - Updates: checked at start and every few hours. With «Actualizar sola» on, an update installs
//!   and restarts only out of combat, a little after a fight ended (never in the middle of one).

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::{Mutex, PoisonError};
use std::time::Duration;
use tauri::{AppHandle, Manager};

/// The argument the Windows «run at login» entry passes, so a start with Windows begins hidden.
pub const WATCH_ARG: &str = "--con-wakfu";
/// Hours between update checks while Elioscope stays open.
pub const CHECK_EVERY: Duration = Duration::from_secs(4 * 60 * 60);
/// Seconds without a fight before an automatic update may restart the app.
pub const QUIET_AFTER_FIGHT_SECS: i64 = 20;
/// Consecutive 5 s checks without Wakfu before hiding (a client restart is not a close).
pub const MISSES_BEFORE_HIDE: u32 = 3;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct LaunchSettings {
    /// Show with Wakfu and hide when the last client closes.
    pub follow_wakfu: bool,
    /// Install updates on their own, out of combat.
    pub auto_update: bool,
    /// Version before an automatic update, to say «se actualizó a …» once after restarting.
    pub updated_from: Option<String>,
}

pub struct LaunchState {
    settings: Mutex<LaunchSettings>,
    file: Option<PathBuf>,
    /// Version whose automatic install failed: not retried until the next periodic check.
    failed: Mutex<Option<String>>,
}

impl LaunchState {
    pub fn new(app: &AppHandle) -> Self {
        let file = app.path().app_config_dir().ok().map(|dir| dir.join("launch.json"));
        let settings = file
            .as_ref()
            .and_then(|path| std::fs::read_to_string(path).ok())
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self { settings: Mutex::new(settings), file, failed: Mutex::new(None) }
    }

    pub fn get(&self) -> LaunchSettings {
        self.settings.lock().unwrap_or_else(PoisonError::into_inner).clone()
    }

    fn save(&self, next: LaunchSettings) {
        if let Some(path) = &self.file {
            if let Some(dir) = path.parent() {
                let _ = std::fs::create_dir_all(dir);
            }
            if let Ok(text) = serde_json::to_string_pretty(&next) {
                let _ = std::fs::write(path, text);
            }
        }
        *self.settings.lock().unwrap_or_else(PoisonError::into_inner) = next;
    }
}

/// What the Wakfu watcher should do after one look at the process list.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FollowAction {
    Nothing,
    Show,
    Hide,
}

/// One step of the watcher: `misses` counts looks in a row without Wakfu.
pub fn follow_step(follow: bool, was_running: bool, running: bool, misses: &mut u32) -> FollowAction {
    if running {
        *misses = 0;
        return if follow && !was_running { FollowAction::Show } else { FollowAction::Nothing };
    }
    *misses = misses.saturating_add(1);
    if follow && *misses == MISSES_BEFORE_HIDE {
        FollowAction::Hide
    } else {
        FollowAction::Nothing
    }
}

/// May an automatic update restart Elioscope now? Only out of combat and a little after the last
/// fight ended (`now` and `ended` in ms), and not for a version that already failed.
pub fn may_auto_restart(auto_update: bool, in_fight: bool, ended: Option<i64>, now: i64, version: &str, failed: Option<&str>) -> bool {
    auto_update
        && !in_fight
        && failed != Some(version)
        && ended.is_none_or(|ended| now - ended >= QUIET_AFTER_FIGHT_SECS * 1000)
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
    }
}

fn hide_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

/// Startup: hide when started with Windows and Wakfu is not open, then watch Wakfu.
pub fn start(app: &AppHandle, started_with_windows: bool) {
    let state = app.state::<LaunchState>();
    if started_with_windows && state.get().follow_wakfu && !crate::combat::log_reader::wakfu_running() {
        hide_main(app);
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let mut was_running = crate::combat::log_reader::wakfu_running();
        let mut misses = 0;
        loop {
            std::thread::sleep(Duration::from_secs(5));
            let running = crate::combat::log_reader::wakfu_running();
            let follow = app.state::<LaunchState>().get().follow_wakfu;
            match follow_step(follow, was_running, running, &mut misses) {
                FollowAction::Show => show_main(&app),
                FollowAction::Hide => {
                    hide_main(&app);
                    crate::combat::ingame_window::close(&app);
                }
                FollowAction::Nothing => {}
            }
            was_running = running;
        }
    });
}

/// Checks for updates at start and every few hours; installs on its own when allowed.
pub fn spawn_update_loop(app: AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(4)).await;
        loop {
            let status = crate::updater::perform_check(&app, false).await;
            *app.state::<LaunchState>().failed.lock().unwrap_or_else(PoisonError::into_inner) = None;
            if let (true, Some(version)) = (status.state == "available", status.available_version.clone()) {
                // Wait out of combat (checking every 15 s) for up to the next periodic check.
                let deadline = std::time::Instant::now() + CHECK_EVERY;
                while std::time::Instant::now() < deadline {
                    let launch = app.state::<LaunchState>();
                    let settings = launch.get();
                    if !settings.auto_update {
                        break;
                    }
                    let (in_fight, ended) = app.state::<crate::combat::CombatState>().hud_activity_state();
                    let failed = launch.failed.lock().unwrap_or_else(PoisonError::into_inner).clone();
                    if may_auto_restart(true, in_fight, ended, now_ms(), &version, failed.as_deref()) {
                        let current = app.package_info().version.to_string();
                        launch.save(LaunchSettings { updated_from: Some(current), ..settings });
                        // On success the app restarts inside this call.
                        if crate::updater::updater_install_and_restart(app.clone()).await.is_err() {
                            let launch = app.state::<LaunchState>();
                            launch.save(LaunchSettings { updated_from: None, ..launch.get() });
                            *launch.failed.lock().unwrap_or_else(PoisonError::into_inner) = Some(version.clone());
                            break;
                        }
                    }
                    tokio::time::sleep(Duration::from_secs(15)).await;
                }
            }
            tokio::time::sleep(CHECK_EVERY).await;
        }
    });
}

// ── Windows «run at login» entry (HKCU\…\Run), only when the player turns it on ──

const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_VALUE: &str = "Elioscope";

#[cfg(windows)]
fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(windows)]
pub fn start_with_windows() -> bool {
    use windows_sys::Win32::System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_SZ, RegGetValueW};
    let (key, value) = (wide(RUN_KEY), wide(RUN_VALUE));
    let mut size = 0u32;
    unsafe {
        RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), value.as_ptr(), RRF_RT_REG_SZ, std::ptr::null_mut(), std::ptr::null_mut(), &mut size) == 0
    }
}

#[cfg(windows)]
pub fn set_start_with_windows(on: bool) -> Result<(), String> {
    use windows_sys::Win32::System::Registry::{HKEY_CURRENT_USER, REG_SZ, RegDeleteKeyValueW, RegSetKeyValueW};
    let (key, value) = (wide(RUN_KEY), wide(RUN_VALUE));
    let code = if on {
        let exe = std::env::current_exe().map_err(|e| format!("No se encontró Elioscope: {e}"))?;
        let command = wide(&format!("\"{}\" {WATCH_ARG}", exe.display()));
        unsafe {
            RegSetKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), value.as_ptr(), REG_SZ, command.as_ptr().cast(), (command.len() * 2) as u32)
        }
    } else {
        let code = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), value.as_ptr()) };
        // Already absent is fine.
        if code == 2 { 0 } else { code }
    };
    if code == 0 { Ok(()) } else { Err(format!("Windows no dejó cambiar el inicio automático (código {code}).")) }
}

#[cfg(not(windows))]
pub fn start_with_windows() -> bool {
    false
}

#[cfg(not(windows))]
pub fn set_start_with_windows(_on: bool) -> Result<(), String> {
    Err("Solo disponible en Windows.".to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchView {
    follow_wakfu: bool,
    auto_update: bool,
    start_with_windows: bool,
}

#[tauri::command]
pub fn launch_get(app: AppHandle) -> LaunchView {
    let settings = app.state::<LaunchState>().get();
    LaunchView { follow_wakfu: settings.follow_wakfu, auto_update: settings.auto_update, start_with_windows: start_with_windows() }
}

#[tauri::command]
pub fn launch_set(app: AppHandle, follow_wakfu: bool, auto_update: bool, start_with_windows: bool) -> Result<LaunchView, String> {
    let state = app.state::<LaunchState>();
    state.save(LaunchSettings { follow_wakfu, auto_update, ..state.get() });
    if start_with_windows != self::start_with_windows() {
        set_start_with_windows(start_with_windows)?;
    }
    Ok(launch_get(app))
}

/// After an automatic update: the version it came from, once («Elioscope se actualizó a …»).
#[tauri::command]
pub fn launch_take_update_notice(app: AppHandle) -> Option<String> {
    let state = app.state::<LaunchState>();
    let settings = state.get();
    let from = settings.updated_from.clone()?;
    state.save(LaunchSettings { updated_from: None, ..settings });
    let now = app.package_info().version.to_string();
    (from != now).then_some(now)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shows_when_wakfu_opens_and_hides_only_after_it_stays_closed() {
        let mut misses = 0;
        assert_eq!(follow_step(true, false, true, &mut misses), FollowAction::Show);
        assert_eq!(follow_step(true, true, true, &mut misses), FollowAction::Nothing, "already shown");
        assert_eq!(follow_step(true, true, false, &mut misses), FollowAction::Nothing, "one miss: maybe a client restart");
        assert_eq!(follow_step(true, false, false, &mut misses), FollowAction::Nothing);
        assert_eq!(follow_step(true, false, false, &mut misses), FollowAction::Hide, "third miss in a row");
        assert_eq!(follow_step(true, false, false, &mut misses), FollowAction::Nothing, "hides once");
        let mut off = 0;
        assert_eq!(follow_step(false, false, true, &mut off), FollowAction::Nothing, "setting off: never moves windows");
        for _ in 0..5 {
            assert_eq!(follow_step(false, true, false, &mut off), FollowAction::Nothing);
        }
    }

    #[test]
    fn automatic_update_waits_out_of_combat_and_skips_a_failed_version() {
        let now = 1_000_000;
        assert!(!may_auto_restart(false, false, None, now, "0.2.0", None), "setting off");
        assert!(!may_auto_restart(true, true, None, now, "0.2.0", None), "never in a fight");
        assert!(!may_auto_restart(true, false, Some(now - 5_000), now, "0.2.0", None), "fight just ended");
        assert!(may_auto_restart(true, false, Some(now - 21_000), now, "0.2.0", None));
        assert!(may_auto_restart(true, false, None, now, "0.2.0", None), "no fight yet");
        assert!(!may_auto_restart(true, false, None, now, "0.2.0", Some("0.2.0")), "failed version waits");
    }

    #[test]
    fn launch_settings_default_off_and_read_old_files() {
        assert_eq!(LaunchSettings::default(), LaunchSettings { follow_wakfu: false, auto_update: false, updated_from: None });
        let old: LaunchSettings = serde_json::from_str(r#"{"followWakfu":true}"#).unwrap();
        assert!(old.follow_wakfu && !old.auto_update);
    }
}
