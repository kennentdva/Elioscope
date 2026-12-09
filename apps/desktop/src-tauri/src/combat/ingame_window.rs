//! Transparent, frameless, click-through in-game HUD window over Wakfu.
//! Adapted from TakTik's `ingame_window.rs` (MIT, Copyright (c) 2026 Utruna).
//!
//! Default placement: right-middle edge (below Wakfu's Turn/Stasis corner and above
//! the bottom-right timeline), draggable by its small top bar and saved across launches.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{
    AppHandle, LogicalSize, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

use super::overlay_server::HudRect;
use super::settings::{HUD_MIN_HEIGHT, HUD_MIN_WIDTH};
use super::{CombatState, HudVisibility};

pub const INGAME_WINDOW: &str = "combat-hud";
const DEFAULT_WIDTH: f64 = 330.0;
const DEFAULT_HEIGHT: f64 = 300.0;
const POLL_INTERVAL: Duration = Duration::from_millis(55);
/// While the HUD is hidden (out of combat or another app in front) nothing needs
/// a fast reaction, so the loop checks less often.
const IDLE_INTERVAL: Duration = Duration::from_millis(220);
/// Time Wakfu takes to draw the card after the right click.
const CARD_OPEN_DELAY: Duration = Duration::from_millis(350);
const DRAG_INTERVAL: Duration = Duration::from_millis(8);
const CONTROLS_MARGIN: f64 = 3.0;

static DRAGGING: AtomicBool = AtomicBool::new(false);
static RESIZING: AtomicBool = AtomicBool::new(false);
static CONTROLS_RECT: Mutex<Option<HudRect>> = Mutex::new(None);
static GRIP_RECT: Mutex<Option<HudRect>> = Mutex::new(None);
static DRAG_RECT: Mutex<Option<HudRect>> = Mutex::new(None);
static COMBO_RECT: Mutex<Vec<HudRect>> = Mutex::new(Vec::new());
static LOOP_RUNNING: AtomicBool = AtomicBool::new(false);

pub fn set_controls_rect(rect: Option<HudRect>) {
    if let Ok(mut guard) = CONTROLS_RECT.lock() {
        *guard = rect;
    }
}

pub fn set_drag_rect(rect: Option<HudRect>) {
    if let Ok(mut guard) = DRAG_RECT.lock() {
        *guard = rect;
    }
}

pub fn set_grip_rect(rect: Option<HudRect>) {
    if let Ok(mut guard) = GRIP_RECT.lock() {
        *guard = rect;
    }
}

/// Rectangle in physical pixels.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PxRect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

/// Keeps a window of size `w`×`h` inside `area`, moving it as little as possible.
pub fn clamp_into(x: i32, y: i32, w: i32, h: i32, area: PxRect) -> (i32, i32) {
    let x = x.min(area.x + area.w - w).max(area.x);
    let y = y.min(area.y + area.h - h).max(area.y);
    (x, y)
}

/// Where the HUD goes after its content changes size. Its content is aligned
/// to the right, so the right edge stays put and the HUD grows to the left,
/// then the whole window is kept on the monitor.
pub fn place_resized(old: PxRect, new_w: i32, new_h: i32, area: PxRect) -> (i32, i32) {
    clamp_into(old.x + old.w - new_w, old.y, new_w, new_h, area)
}

fn work_area(window: &WebviewWindow) -> Option<PxRect> {
    let monitor = window.current_monitor().ok().flatten()?;
    let area = monitor.work_area();
    Some(PxRect {
        x: area.position.x,
        y: area.position.y,
        w: area.size.width as i32,
        h: area.size.height as i32,
    })
}

fn window_rect(window: &WebviewWindow) -> Option<PxRect> {
    let pos = window.outer_position().ok()?;
    let size = window.outer_size().ok()?;
    Some(PxRect { x: pos.x, y: pos.y, w: size.width as i32, h: size.height as i32 })
}

/// Size chosen by resizing, in logical pixels.
fn fixed_size(app: &AppHandle) -> Option<(f64, f64)> {
    let settings = app.state::<CombatState>().settings();
    Some((f64::from(settings.hud_width?), f64::from(settings.hud_height?)))
}

pub fn set_combo_rect(tiles: Vec<HudRect>) {
    if let Ok(mut guard) = COMBO_RECT.lock() {
        *guard = tiles;
    }
}

pub fn open(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<CombatState>();
    let port = state.overlay_port();
    if port == 0 {
        return Err("El servidor local del HUD no está activo.".into());
    }
    if let Some(win) = app.get_webview_window(INGAME_WINDOW) {
        foreground::set_shown(&win, true);
        return Ok(());
    }

    let url: tauri::Url = format!("http://127.0.0.1:{port}/?ingame")
        .parse()
        .map_err(|_| "URL de HUD inválida.")?;

    let (start_w, start_h) = fixed_size(app).unwrap_or((DEFAULT_WIDTH, DEFAULT_HEIGHT));
    let builder = WebviewWindowBuilder::new(app, INGAME_WINDOW, WebviewUrl::External(url))
        .title("Elioscope HUD")
        .inner_size(start_w, start_h)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .focusable(false)
        .minimizable(false)
        .maximizable(false)
        .closable(false);

    let saved_pos = {
        let s = state.settings();
        match (s.hud_x, s.hud_y) {
            (Some(x), Some(y)) => Some((x, y)),
            _ => None,
        }
    };

    let window = builder
        .build()
        .map_err(|e| format!("No se pudo abrir la ventana HUD: {e}"))?;

    let _ = window.set_ignore_cursor_events(true);

    if let Some((x, y)) = saved_pos {
        let _ = window.set_position(PhysicalPosition::new(x, y));
    } else if let Ok(Some(mon)) = window.current_monitor() {
        // Default position: right-middle edge (below Turn/Stasis badge, above timeline)
        let area = mon.work_area();
        let scale = window.scale_factor().unwrap_or(1.0);
        let w_px = (start_w * scale).round() as i32;
        let x = area.position.x + area.size.width as i32 - w_px - 18;
        let y = area.position.y + ((area.size.height as f64) * 0.16).round() as i32;
        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
    // A saved position from another monitor layout must not leave the HUD off screen.
    if let (Some(rect), Some(area)) = (window_rect(&window), work_area(&window)) {
        let (x, y) = clamp_into(rect.x, rect.y, rect.w, rect.h, area);
        if (x, y) != (rect.x, rect.y) {
            let _ = window.set_position(PhysicalPosition::new(x, y));
        }
    }

    foreground::set_shown(&window, true);
    ensure_watcher_loop(app);
    Ok(())
}

pub fn close(app: &AppHandle) {
    if let Some(win) = app.get_webview_window(INGAME_WINDOW) {
        let _ = win.close();
    }
}

pub fn fit(app: &AppHandle, width: f64, height: f64, grow: bool) {
    let Some(window) = app.get_webview_window(INGAME_WINDOW) else {
        return;
    };
    let Ok(scale) = window.scale_factor() else {
        return;
    };
    if RESIZING.load(Ordering::Relaxed) {
        return;
    }
    let asked = (width.clamp(160.0, 900.0).ceil(), height.clamp(60.0, 1000.0).ceil());
    // A size chosen by resizing wins, except while the spell card needs more room.
    let (width, height) = match fixed_size(app) {
        Some((w, h)) if grow => (w.max(asked.0), h.max(asked.1)),
        Some(fixed) => fixed,
        None => asked,
    };
    let new_size: PhysicalSize<u32> = LogicalSize::new(width, height).to_physical(scale);
    let Some(old) = window_rect(&window) else { return };
    if (old.w, old.h) == (new_size.width as i32, new_size.height as i32) {
        return;
    }
    let _ = window.set_size(new_size);
    if let Some(area) = work_area(&window) {
        let (x, y) = place_resized(old, new_size.width as i32, new_size.height as i32, area);
        if (x, y) != (old.x, old.y) {
            let _ = window.set_position(PhysicalPosition::new(x, y));
        }
    }
}

/// Resizes the HUD from its bottom-right grip while the left button is held,
/// then saves the size in logical pixels.
pub fn start_resize(app: &AppHandle) {
    let Some(window) = app.get_webview_window(INGAME_WINDOW) else {
        return;
    };
    if RESIZING.swap(true, Ordering::Relaxed) {
        return;
    }
    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let scale = window.scale_factor().unwrap_or(1.0);
        let min_w = (f64::from(HUD_MIN_WIDTH) * scale).round() as i32;
        let min_h = (f64::from(HUD_MIN_HEIGHT) * scale).round() as i32;
        if let (Some((start_x, start_y)), Some(origin)) =
            (foreground::cursor_position(), window_rect(&window))
        {
            let area = work_area(&window);
            while foreground::left_button_down() {
                if let Some((x, y)) = foreground::cursor_position() {
                    let mut w = (origin.w + x - start_x).max(min_w);
                    let mut h = (origin.h + y - start_y).max(min_h);
                    if let Some(area) = area {
                        w = w.min(area.x + area.w - origin.x).max(min_w);
                        h = h.min(area.y + area.h - origin.y).max(min_h);
                    }
                    let _ = window.set_size(PhysicalSize::new(w as u32, h as u32));
                }
                tokio::time::sleep(DRAG_INTERVAL).await;
            }
            if let Some(rect) = window_rect(&window) {
                let w = (f64::from(rect.w) / scale).round() as u32;
                let h = (f64::from(rect.h) / scale).round() as u32;
                let state = app_handle.state::<CombatState>();
                state.save_hud_size(&app_handle, Some((w, h)));
            }
        }
        RESIZING.store(false, Ordering::Relaxed);
    });
}

pub fn start_drag(app: &AppHandle) {
    let Some(window) = app.get_webview_window(INGAME_WINDOW) else {
        return;
    };
    if DRAGGING.swap(true, Ordering::Relaxed) {
        return;
    }
    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        if let (Some((start_x, start_y)), Ok(origin)) =
            (foreground::cursor_position(), window.outer_position())
        {
            while foreground::left_button_down() {
                if let Some((x, y)) = foreground::cursor_position() {
                    let target = PhysicalPosition::new(origin.x + x - start_x, origin.y + y - start_y);
                    let _ = window.set_position(target);
                }
                tokio::time::sleep(DRAG_INTERVAL).await;
            }
            if let Ok(final_pos) = window.outer_position() {
                let state = app_handle.state::<CombatState>();
                state.save_hud_position(final_pos.x, final_pos.y);
            }
        }
        DRAGGING.store(false, Ordering::Relaxed);
    });
}

pub fn focus_main_window(app: &AppHandle) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.unminimize();
        let _ = main.show();
        let _ = main.set_focus();
    }
}

fn ensure_watcher_loop(app: &AppHandle) {
    if LOOP_RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut last_ignore = true;
        let mut last_hover: Option<usize> = None;
        let mut last_visibility = None;
        let mut last_farm: Option<bool> = None;
        let mut last_toast: Option<bool> = None;
        let mut right_was_down = false;
        let mut left_was_down = false;
        let mut last_card_read = std::time::Instant::now() - Duration::from_secs(5);
        let mut idle = false;
        let mut last_capture: Option<bool> = None;
        loop {
            tokio::time::sleep(if idle { IDLE_INTERVAL } else { POLL_INTERVAL }).await;
            let state = app.state::<CombatState>();
            let Some(window) = app.get_webview_window(INGAME_WINDOW) else {
                state
                    .core
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner)
                    .diagnostics
                    .set_hud(None);
                LOOP_RUNNING.store(false, Ordering::SeqCst);
                break;
            };
            let settings = state.settings();
            if !settings.hud_enabled {
                let _ = window.close();
                state
                    .core
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner)
                    .diagnostics
                    .set_hud(None);
                LOOP_RUNNING.store(false, Ordering::SeqCst);
                break;
            }

            if last_capture != Some(settings.hud_in_captures) {
                foreground::set_capturable(&window, settings.hud_in_captures);
                last_capture = Some(settings.hud_in_captures);
            }

            let own_in_front = foreground::own_in_front(&window);

            // Right click in Wakfu during a fight opens a fighter's card: read it
            // a moment later. Only the mouse state is read, from Windows.
            let right_down = foreground::right_button_down();
            if settings.auto_enemy_card && right_was_down && !right_down && !own_in_front
                && last_card_read.elapsed() >= Duration::from_millis(900)
                && state.hud_activity_state().0
                && foreground::wakfu_or_own_in_front(&window) == Some(true)
            {
                last_card_read = std::time::Instant::now();
                let app_card = app.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(CARD_OPEN_DELAY).await;
                    app_card.state::<CombatState>().read_enemy_card(&app_card, true);
                });
            }
            right_was_down = right_down;
            let front_ok = if !settings.only_over_wakfu || DRAGGING.load(Ordering::Relaxed) {
                true
            } else {
                foreground::wakfu_or_own_in_front(&window).unwrap_or(true)
            };

            // The HUD stays up outside a fight only to report a reader problem
            // (no log found, read error). Before the first fight of the session
            // it hides like after any fight; it used to stay over the game.
            // The farming view appears when a fight's hold ends with no new log line,
            // so the HUD page is told here rather than on the next log change.
            let farm_now = state.farm_hud_visible();
            let toast_now = state.toast_visible();
            if last_farm != Some(farm_now) || last_toast != Some(toast_now) {
                last_farm = Some(farm_now);
                last_toast = Some(toast_now);
                state.push_overlay_snapshot();
            }
            let combat_ok = if !settings.auto_hide_out_of_combat
                || own_in_front
                || DRAGGING.load(Ordering::Relaxed)
                || state.reader_needs_attention()
                || farm_now
                || toast_now
            {
                true
            } else {
                let (live, last_ended_at) = state.hud_activity_state();
                if live {
                    true
                } else if let Some(ended_at) = last_ended_at {
                    let now = super::saved_fights::now_ms();
                    let hold_ms = i64::from(settings.auto_hide_seconds.clamp(3, 120)) * 1000;
                    now.saturating_sub(ended_at) <= hold_ms
                } else {
                    false
                }
            };

            let visibility = if !front_ok {
                HudVisibility::ForegroundUnrecognized
            } else if !combat_ok {
                HudVisibility::OutsideCombat
            } else {
                HudVisibility::Visible
            };
            if last_visibility != Some(visibility) {
                state
                    .core
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner)
                    .diagnostics
                    .set_hud(Some(visibility));
                last_visibility = Some(visibility);
            }
            let should_show = visibility == HudVisibility::Visible;
            idle = !should_show && !DRAGGING.load(Ordering::Relaxed);
            foreground::set_shown(&window, should_show);

            if !should_show {
                if last_hover.is_some() {
                    last_hover = None;
                    state.broadcast_hud_hover(None);
                }
                continue;
            }

            // A press on the grab handle starts the move from here, so it works even
            // when the click never reaches the page (Wakfu in front, click-through lag).
            let left_down = foreground::left_button_down();
            if left_down && !left_was_down && !RESIZING.load(Ordering::Relaxed) {
                let handle = DRAG_RECT.lock().ok().and_then(|g| *g);
                if handle.is_some_and(|rect| cursor_over(&window, rect)) {
                    start_drag(&app);
                }
            }
            left_was_down = left_down;

            let over_bar = cursor_over_controls(&window);
            let want_ignore = !over_bar
                && !DRAGGING.load(Ordering::Relaxed)
                && !RESIZING.load(Ordering::Relaxed);
            if want_ignore != last_ignore {
                let _ = window.set_ignore_cursor_events(want_ignore);
                last_ignore = want_ignore;
            }

            // Passive hover detection over spell tiles (keeps 100% click-through to Wakfu!)
            let hovered = if DRAGGING.load(Ordering::Relaxed) {
                None
            } else {
                hovered_combo_tile(&window)
            };
            if hovered != last_hover {
                last_hover = hovered;
                state.broadcast_hud_hover(hovered);
            }
        }
    });
}

fn hovered_combo_tile(window: &WebviewWindow) -> Option<usize> {
    let tiles = COMBO_RECT.lock().ok()?.clone();
    if tiles.is_empty() {
        return None;
    }
    let (cx, cy) = foreground::cursor_position()?;
    let pos = window.outer_position().ok()?;
    let scale = window.scale_factor().ok()?;
    let lx = f64::from(cx - pos.x) / scale;
    let ly = f64::from(cy - pos.y) / scale;
    tile_at(&tiles, lx, ly)
}

/// Index of the spell tile under a point in the HUD's logical coordinates.
fn tile_at(tiles: &[HudRect], x: f64, y: f64) -> Option<usize> {
    tiles
        .iter()
        .position(|t| x >= t.x && x <= t.x + t.width && y >= t.y && y <= t.y + t.height)
}

fn cursor_over_controls(window: &WebviewWindow) -> bool {
    let grip = GRIP_RECT.lock().ok().and_then(|g| *g);
    let controls = CONTROLS_RECT.lock().ok().and_then(|g| *g);
    [controls, grip]
        .into_iter()
        .flatten()
        .any(|rect| cursor_over(window, rect))
}

fn cursor_over(window: &WebviewWindow, rect: HudRect) -> bool {
    let (Some((cx, cy)), Ok(pos), Ok(scale)) = (
        foreground::cursor_position(),
        window.outer_position(),
        window.scale_factor(),
    ) else {
        return false;
    };
    let lx = f64::from(cx - pos.x) / scale;
    let ly = f64::from(cy - pos.y) / scale;
    lx >= rect.x - CONTROLS_MARGIN
        && lx <= rect.x + rect.width + CONTROLS_MARGIN
        && ly >= rect.y - CONTROLS_MARGIN
        && ly <= rect.y + rect.height + CONTROLS_MARGIN
}

fn is_wakfu_title(title: &str) -> bool {
    let title = title.trim().to_ascii_lowercase();
    title == "wakfu" || title.ends_with(" - wakfu")
}

/// Wakfu runs as `jre\bin\javaw.exe` inside its install folder for both
/// Ankama (`...\Ankama\Wakfu`) and Steam (`...\steamapps\common\Wakfu`).
pub(crate) fn is_wakfu_executable(path: &str) -> bool {
    let path = path.to_ascii_lowercase().replace('/', "\\");
    path.contains("\\wakfu\\") || path.ends_with("\\wakfu.exe")
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: PxRect = PxRect { x: 0, y: 0, w: 1920, h: 1040 };

    #[test]
    fn hud_at_the_right_edge_grows_left_and_stays_on_screen() {
        // Default spot: 330 px wide, 18 px from the right edge (the reported cut).
        let old = PxRect { x: 1920 - 330 - 18, y: 166, w: 330, h: 120 };
        let (x, y) = place_resized(old, 560, 300, SCREEN);
        assert_eq!(x + 560, old.x + old.w, "right edge stays put");
        assert!(x + 560 <= SCREEN.w && y + 300 <= SCREEN.h);
    }

    #[test]
    fn hud_wider_than_the_space_left_is_pushed_back_inside() {
        let old = PxRect { x: 10, y: 900, w: 200, h: 100 };
        let (x, y) = place_resized(old, 400, 300, SCREEN);
        assert_eq!(x, 0);
        assert_eq!(y, SCREEN.h - 300);
        // A saved position from a larger monitor is moved back on screen.
        assert_eq!(clamp_into(2500, -50, 330, 120, SCREEN), (1920 - 330, 0));
    }

    #[test]
    fn hover_finds_the_tile_in_a_wrapped_second_row() {
        let tile = |x: f64, y: f64| HudRect { x, y, width: 36.0, height: 36.0 };
        let tiles = [tile(4.0, 60.0), tile(45.0, 60.0), tile(4.0, 101.0)];
        assert_eq!(tile_at(&tiles, 50.0, 70.0), Some(1));
        assert_eq!(tile_at(&tiles, 10.0, 110.0), Some(2));
        assert_eq!(tile_at(&tiles, 50.0, 110.0), None);
    }

    #[test]
    fn wakfu_window_is_recognized_by_title_or_install_path() {
        assert!(is_wakfu_title("WAKFU"));
        assert!(is_wakfu_title("Jalató - Wakfu"));
        assert!(!is_wakfu_title("Elioscope"));
        assert!(is_wakfu_title("Kensra - WAKFU"));
        assert!(!is_wakfu_title("Wakfu | Lordz - Discord"));
        assert!(!is_wakfu_title("Elioscope y registros de Wakfu"));
        assert!(is_wakfu_executable(r"D:\SteamLibrary\steamapps\common\Wakfu\jre\bin\javaw.exe"));
        assert!(is_wakfu_executable(r"C:\Users\a\AppData\Local\Ankama\Wakfu\jre\bin\javaw.exe"));
        assert!(!is_wakfu_executable(r"C:\Program Files\Java\bin\javaw.exe"));
    }
}

pub(crate) mod foreground {
    #[cfg(windows)]
    mod imp {
        use super::super::{is_wakfu_executable, is_wakfu_title};
        use tauri::WebviewWindow;
        use windows_sys::Win32::Foundation::POINT;
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetCursorPos, GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId,
            IsWindowVisible, SetWindowDisplayAffinity, ShowWindow, SW_HIDE, SW_SHOWNOACTIVATE,
            WDA_EXCLUDEFROMCAPTURE, WDA_NONE,
        };

        /// Hides the HUD from screen captures and streams; the player still sees it.
        /// Windows 10 2004+; older versions ignore the request and keep it visible.
        pub fn set_capturable(window: &WebviewWindow, capturable: bool) {
            if let Ok(hwnd) = window.hwnd() {
                unsafe {
                    SetWindowDisplayAffinity(hwnd.0, if capturable { WDA_NONE } else { WDA_EXCLUDEFROMCAPTURE });
                }
            }
        }

        pub fn own_in_front(window: &WebviewWindow) -> bool {
            let Ok(overlay) = window.hwnd() else { return false };
            unsafe {
                let hwnd = GetForegroundWindow();
                if hwnd.is_null() {
                    return false;
                }
                if hwnd == overlay.0 {
                    return true;
                }
                let mut pid = 0u32;
                GetWindowThreadProcessId(hwnd, &mut pid);
                pid == std::process::id()
            }
        }

        pub fn wakfu_or_own_in_front(window: &WebviewWindow) -> Option<bool> {
            let overlay = window.hwnd().ok()?.0;
            unsafe {
                let hwnd = GetForegroundWindow();
                if hwnd.is_null() {
                    return Some(false);
                }
                if hwnd == overlay {
                    return Some(true);
                }
                // The answer only changes when another window comes to the front:
                // reading the process path every tick is what cost CPU at rest.
                if let Some((cached, answer)) = *FRONT_CACHE.lock().unwrap_or_else(std::sync::PoisonError::into_inner) {
                    if cached == hwnd as isize {
                        return Some(answer);
                    }
                }
                let answer = front_is_wakfu(hwnd);
                *FRONT_CACHE.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = Some((hwnd as isize, answer));
                Some(answer)
            }
        }

        static FRONT_CACHE: std::sync::Mutex<Option<(isize, bool)>> = std::sync::Mutex::new(None);

        /// Is this foreground window Wakfu? (Not called for the HUD itself.)
        unsafe fn front_is_wakfu(hwnd: windows_sys::Win32::Foundation::HWND) -> bool {
            unsafe {
                let mut pid = 0u32;
                GetWindowThreadProcessId(hwnd, &mut pid);
                // Only the HUD itself counts as "ours": over the main Elioscope
                // window (Alt+Tab) the HUD must hide like over any other app.
                if pid == std::process::id() {
                    return false;
                }
                // The game process decides. The title is only a fallback when the
                // path can't be read, and must be Wakfu's own (`Name - WAKFU`), not
                // a Discord channel or a browser tab that mentions Wakfu.
                if let Some(path) = process_path(pid) {
                    return is_wakfu_executable(&path);
                }
                let mut buffer = [0u16; 256];
                let len = GetWindowTextW(hwnd, buffer.as_mut_ptr(), buffer.len() as i32);
                len > 0 && is_wakfu_title(&String::from_utf16_lossy(&buffer[..len as usize]))
            }
        }

        /// Reads only the executable path of the foreground process.
        fn process_path(pid: u32) -> Option<String> {
            crate::combat::log_reader::executable_path(pid)
                .map(|path| path.to_string_lossy().into_owned())
        }

        pub fn cursor_position() -> Option<(i32, i32)> {
            let mut point = POINT { x: 0, y: 0 };
            (unsafe { GetCursorPos(&mut point) } != 0).then_some((point.x, point.y))
        }

        pub fn left_button_down() -> bool {
            unsafe { GetAsyncKeyState(i32::from(VK_LBUTTON)) as u16 & 0x8000 != 0 }
        }

        pub fn right_button_down() -> bool {
            unsafe { GetAsyncKeyState(i32::from(VK_RBUTTON)) as u16 & 0x8000 != 0 }
        }

        pub fn set_shown(window: &WebviewWindow, show: bool) {
            let Ok(hwnd) = window.hwnd() else { return };
            unsafe {
                if (IsWindowVisible(hwnd.0) != 0) == show {
                    return;
                }
                ShowWindow(hwnd.0, if show { SW_SHOWNOACTIVATE } else { SW_HIDE });
            }
        }
    }

    #[cfg(not(windows))]
    mod imp {
        use tauri::WebviewWindow;
        pub fn set_capturable(_window: &WebviewWindow, _capturable: bool) {}

        pub fn own_in_front(_window: &WebviewWindow) -> bool {
            false
        }
        pub fn wakfu_or_own_in_front(_window: &WebviewWindow) -> Option<bool> {
            Some(true)
        }
        pub fn cursor_position() -> Option<(i32, i32)> {
            None
        }
        pub fn left_button_down() -> bool {
            false
        }
        pub fn right_button_down() -> bool {
            false
        }
        pub fn set_shown(window: &WebviewWindow, show: bool) {
            if show {
                let _ = window.show();
            } else {
                let _ = window.hide();
            }
        }
    }

    pub use imp::*;
}
