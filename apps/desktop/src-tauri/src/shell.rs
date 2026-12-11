//! The main window as an orb: a small floating ball that opens a radial menu,
//! and a panel with the chosen section. The orb keeps its place on screen when
//! the window changes size, so the menu and the panel open around it.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, WebviewWindow};

/// Window size (logical px) and where the orb's centre sits inside it.
struct Layout {
    width: f64,
    height: f64,
    orb_x: f64,
    orb_y: f64,
}

const ORB: Layout = Layout { width: 76.0, height: 76.0, orb_x: 38.0, orb_y: 38.0 };
const MENU: Layout = Layout { width: 320.0, height: 320.0, orb_x: 160.0, orb_y: 160.0 };
/// The panel header draws the orb at its top-left corner.
const PANEL_ORB: (f64, f64) = (30.0, 28.0);
const PANEL_DEFAULT: (f64, f64) = (1180.0, 760.0);
const PANEL_MIN: (f64, f64) = (720.0, 480.0);

#[derive(Clone, Serialize, Deserialize)]
struct Saved {
    /// Orb centre on screen, physical px.
    orb: Option<(i32, i32)>,
    /// Panel size, logical px.
    panel: (f64, f64),
    /// Where the player left the panel (top-left, physical px); it reopens there.
    #[serde(default)]
    panel_at: Option<(i32, i32)>,
}

impl Default for Saved {
    fn default() -> Self {
        Self { orb: None, panel: PANEL_DEFAULT, panel_at: None }
    }
}

pub struct ShellState {
    mode: Mutex<String>,
    saved: Mutex<Saved>,
    /// Where the menu or panel window was placed; if it hasn't moved since,
    /// the orb goes back to its own spot rather than to a spot shifted to fit.
    placed: Mutex<Option<(i32, i32)>>,
    file: Option<PathBuf>,
}

impl ShellState {
    pub fn new(app: &AppHandle) -> Self {
        let file = app.path().app_config_dir().ok().map(|dir| dir.join("shell.json"));
        let saved = file
            .as_ref()
            .and_then(|path| std::fs::read_to_string(path).ok())
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self { mode: Mutex::new("init".into()), saved: Mutex::new(saved), placed: Mutex::new(None), file }
    }

    fn save(&self) {
        let Some(path) = &self.file else { return };
        let saved = self.saved.lock().unwrap_or_else(std::sync::PoisonError::into_inner).clone();
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Ok(text) = serde_json::to_string(&saved) {
            let _ = std::fs::write(path, text);
        }
    }
}

fn layout_of(mode: &str, panel: (f64, f64)) -> Layout {
    match mode {
        "menu" => MENU,
        "panel" => Layout { width: panel.0, height: panel.1, orb_x: PANEL_ORB.0, orb_y: PANEL_ORB.1 },
        _ => ORB,
    }
}

/// Default orb spot: near the top-right corner of the main screen.
fn default_orb(window: &WebviewWindow) -> Option<(i32, i32)> {
    let monitor = window.primary_monitor().ok().flatten()?;
    let area = monitor.work_area();
    let scale = monitor.scale_factor();
    Some((
        area.position.x + area.size.width as i32 - (180.0 * scale) as i32,
        area.position.y + (180.0 * scale) as i32,
    ))
}

/// Resize the window for `mode` keeping the orb where it is, inside the screen.
pub fn apply(app: &AppHandle, mode: &str, on_top: bool) -> Result<(), String> {
    let window = app.get_webview_window("main").ok_or("No está la ventana principal.")?;
    if mode != "panel" {
        let _ = window.set_fullscreen(false);
        let _ = window.unmaximize();
    }
    let state = app.state::<ShellState>();
    let previous = state.mode.lock().unwrap_or_else(std::sync::PoisonError::into_inner).clone();
    let mut saved = state.saved.lock().unwrap_or_else(std::sync::PoisonError::into_inner).clone();

    // Where the orb is now; the panel's own size and place are remembered when leaving it.
    if previous == "panel" {
        if let Ok(pos) = window.outer_position() {
            saved.panel_at = Some((pos.x, pos.y));
        }
        if let (Ok(size), Ok(scale)) = (window.inner_size(), window.scale_factor()) {
            let logical = size.to_logical::<f64>(scale);
            if logical.width >= PANEL_MIN.0 && logical.height >= PANEL_MIN.1 {
                saved.panel = (logical.width, logical.height);
            }
        }
    }
    let placed = *state.placed.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let moved_by_user = match (window.outer_position().ok(), placed) {
        (Some(now), Some(at)) => (now.x - at.0).abs() > 2 || (now.y - at.1).abs() > 2,
        _ => true,
    };
    // The orb has its own place: only dragging the orb itself moves it.
    let _ = moved_by_user;
    let orb = if window.is_visible().unwrap_or(false) && previous == "orb" {
        current_orb(&window, &previous, saved.panel)
    } else {
        None
    }
    .or(saved.orb)
    .or_else(|| default_orb(&window))
    .ok_or("No se encontró la pantalla.")?;

    let monitor = window
        .monitor_from_point(orb.0 as f64, orb.1 as f64)
        .ok()
        .flatten()
        .or_else(|| window.primary_monitor().ok().flatten())
        .ok_or("No se encontró la pantalla.")?;
    let scale = monitor.scale_factor();
    let area = monitor.work_area();

    // The panel never grows past the screen.
    let max_w = area.size.width as f64 / scale - 16.0;
    let max_h = area.size.height as f64 / scale - 16.0;
    let panel = (saved.panel.0.min(max_w).max(PANEL_MIN.0.min(max_w)), saved.panel.1.min(max_h).max(PANEL_MIN.1.min(max_h)));
    let layout = layout_of(mode, panel);

    let width = (layout.width * scale) as i32;
    let height = (layout.height * scale) as i32;
    let left = area.position.x;
    let top = area.position.y;
    let right = left + area.size.width as i32;
    let bottom = top + area.size.height as i32;
    // The panel goes back where the player left it, if that spot is still on a screen.
    let panel_spot = (mode == "panel").then_some(saved.panel_at).flatten()
        .filter(|at| window.monitor_from_point(at.0 as f64 + 40.0, at.1 as f64 + 20.0).ok().flatten().is_some());
    let (x, y) = match panel_spot {
        Some(at) => (at.0, at.1),
        None => (
            (orb.0 - (layout.orb_x * scale) as i32).clamp(left, (right - width).max(left)),
            (orb.1 - (layout.orb_y * scale) as i32).clamp(top, (bottom - height).max(top)),
        ),
    };

    let resizable = mode == "panel";
    let _ = window.set_resizable(resizable);
    if resizable {
        let _ = window.set_min_size(Some(LogicalSize::new(PANEL_MIN.0.min(max_w), PANEL_MIN.1.min(max_h))));
    } else {
        let _ = window.set_min_size(None::<LogicalSize<f64>>);
    }
    let _ = window.set_size(LogicalSize::new(layout.width, layout.height));
    let _ = window.set_position(PhysicalPosition::new(x, y));
    let _ = window.set_always_on_top(on_top);
    // The orb (and its menu) floats like the HUD, out of the taskbar; the panel is a normal
    // window there, so Alt+Tab and the taskbar can bring it back.
    let _ = window.set_skip_taskbar(mode != "panel");
    let _ = window.show();
    if mode != "orb" {
        let _ = window.set_focus();
    }

    *state.placed.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = (mode != "orb").then_some((x, y));
    // Remember only where the orb really is (after clamping), not where it was asked.
    if mode == "orb" {
        saved.orb = Some((x + (ORB.orb_x * scale) as i32, y + (ORB.orb_y * scale) as i32));
    } else if previous == "orb" {
        saved.orb = Some(orb);
    }
    *state.saved.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = saved;
    *state.mode.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = mode.to_string();
    state.save();
    Ok(())
}

/// Orb centre on screen for the window as it is now.
fn current_orb(window: &WebviewWindow, mode: &str, panel: (f64, f64)) -> Option<(i32, i32)> {
    let scale = window.scale_factor().ok()?;
    let pos = window.outer_position().ok()?;
    let layout = layout_of(mode, panel);
    Some((pos.x + (layout.orb_x * scale) as i32, pos.y + (layout.orb_y * scale) as i32))
}

static MOVES: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// The window moved (the orb is dragged): save its place once it stops moving.
pub fn schedule_remember(app: &AppHandle) {
    use std::sync::atomic::Ordering;
    let ticket = MOVES.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(600)).await;
        if MOVES.load(Ordering::SeqCst) == ticket {
            remember_position(&app);
        }
    });
}

/// The orb was dragged: remember its new place.
pub fn remember_position(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    let state = app.state::<ShellState>();
    let mode = state.mode.lock().unwrap_or_else(std::sync::PoisonError::into_inner).clone();
    if mode == "panel" {
        if let Ok(pos) = window.outer_position() {
            state.saved.lock().unwrap_or_else(std::sync::PoisonError::into_inner).panel_at = Some((pos.x, pos.y));
            state.save();
        }
        return;
    }
    if mode != "orb" {
        return;
    }
    if let Some(orb) = current_orb(&window, "orb", PANEL_DEFAULT) {
        state.saved.lock().unwrap_or_else(std::sync::PoisonError::into_inner).orb = Some(orb);
        state.save();
    }
}

#[tauri::command]
pub fn shell_mode(app: AppHandle, mode: String, on_top: bool) -> Result<String, String> {
    let mode = match mode.as_str() {
        "menu" | "panel" => mode,
        _ => "orb".to_string(),
    };
    apply(&app, &mode, on_top)?;
    Ok(mode)
}

#[tauri::command]
pub fn shell_get_mode(app: AppHandle) -> String {
    app.state::<ShellState>().mode.lock().unwrap_or_else(std::sync::PoisonError::into_inner).clone()
}

#[tauri::command]
pub fn shell_toggle_fullscreen(app: AppHandle) -> Result<bool, String> {
    let window = app.get_webview_window("main").ok_or("No está la ventana principal.")?;
    let active = window.is_fullscreen().unwrap_or(false);
    let next = !active;
    window.set_fullscreen(next).map_err(|e| e.to_string())?;
    Ok(next)
}

/// The orb only floats over Wakfu (or Elioscope itself). Over other programs it hides, and it
/// stays visible while Wakfu is closed so Elioscope can still be used on its own.
pub fn spawn_orb_follow(app: AppHandle) {
    use crate::combat::ingame_window::foreground;
    std::thread::spawn(move || {
        let mut wakfu_open = crate::combat::log_reader::wakfu_running();
        let mut checked = std::time::Instant::now();
        let mut hud_checked = std::time::Instant::now();
        loop {
            std::thread::sleep(std::time::Duration::from_millis(400));
            // The HUD is on but its window is missing (it failed to open at startup):
            // open it here instead of waiting for a settings change.
            if hud_checked.elapsed() > std::time::Duration::from_secs(3) {
                hud_checked = std::time::Instant::now();
                ensure_hud(&app);
            }
            let Some(window) = app.get_webview_window("main") else { continue };
            let mode = app.state::<ShellState>().mode.lock().unwrap_or_else(std::sync::PoisonError::into_inner).clone();
            if mode != "orb" {
                continue;
            }
            if checked.elapsed() > std::time::Duration::from_secs(5) {
                wakfu_open = crate::combat::log_reader::wakfu_running();
                checked = std::time::Instant::now();
            }
            let show = !wakfu_open
                || foreground::own_in_front(&window)
                || foreground::wakfu_or_own_in_front(&window).unwrap_or(true);
            foreground::set_shown(&window, show);
        }
    });
}

/// Opens the HUD window when the HUD is enabled, the overlay server is up and the window is
/// missing. Never closes or hides it: visibility (combat, Wakfu in front) belongs to ingame_window.
fn ensure_hud(app: &AppHandle) {
    use crate::combat::{CombatState, ingame_window};
    let state = app.state::<CombatState>();
    if !state.settings().hud_enabled || state.overlay_port() == 0
        || app.get_webview_window(ingame_window::INGAME_WINDOW).is_some()
    {
        return;
    }
    let app = app.clone();
    // Creating a webview from a plain thread deadlocks WebView2: go through the async runtime.
    tauri::async_runtime::spawn(async move {
        let _ = ingame_window::open(&app);
    });
}
