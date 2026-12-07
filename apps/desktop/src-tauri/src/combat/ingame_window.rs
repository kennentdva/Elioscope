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
use super::{CombatState, HudVisibility};

pub const INGAME_WINDOW: &str = "combat-hud";
const DEFAULT_WIDTH: f64 = 330.0;
const DEFAULT_HEIGHT: f64 = 300.0;
const POLL_INTERVAL: Duration = Duration::from_millis(55);
const DRAG_INTERVAL: Duration = Duration::from_millis(8);
const CONTROLS_MARGIN: f64 = 3.0;

static DRAGGING: AtomicBool = AtomicBool::new(false);
static CONTROLS_RECT: Mutex<Option<HudRect>> = Mutex::new(None);
static COMBO_RECT: Mutex<Option<(HudRect, usize)>> = Mutex::new(None);
static LOOP_RUNNING: AtomicBool = AtomicBool::new(false);

pub fn set_controls_rect(rect: Option<HudRect>) {
    if let Ok(mut guard) = CONTROLS_RECT.lock() {
        *guard = rect;
    }
}

pub fn set_combo_rect(rect: Option<(HudRect, usize)>) {
    if let Ok(mut guard) = COMBO_RECT.lock() {
        *guard = rect;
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

    let builder = WebviewWindowBuilder::new(app, INGAME_WINDOW, WebviewUrl::External(url))
        .title("Elioscope HUD")
        .inner_size(DEFAULT_WIDTH, DEFAULT_HEIGHT)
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
        let w_px = (DEFAULT_WIDTH * scale).round() as i32;
        let x = area.position.x + area.size.width as i32 - w_px - 18;
        let y = area.position.y + ((area.size.height as f64) * 0.16).round() as i32;
        let _ = window.set_position(PhysicalPosition::new(x, y));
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

pub fn fit(app: &AppHandle, width: f64, height: f64) {
    let Some(window) = app.get_webview_window(INGAME_WINDOW) else {
        return;
    };
    let Ok(scale) = window.scale_factor() else {
        return;
    };
    let new_size: PhysicalSize<u32> =
        LogicalSize::new(width.clamp(220.0, 560.0).ceil(), height.clamp(80.0, 760.0).ceil())
            .to_physical(scale);
    if window.outer_size().ok() == Some(new_size) {
        return;
    }
    let _ = window.set_size(new_size);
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
        loop {
            tokio::time::sleep(POLL_INTERVAL).await;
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

            let own_in_front = foreground::own_in_front(&window);
            let front_ok = if !settings.only_over_wakfu || DRAGGING.load(Ordering::Relaxed) {
                true
            } else {
                foreground::wakfu_or_own_in_front(&window).unwrap_or(true)
            };

            // Until Wakfu lines produce combat updates, the HUD stays up to show
            // the reader status instead of disappearing over the game.
            let combat_ok = if !settings.auto_hide_out_of_combat
                || own_in_front
                || DRAGGING.load(Ordering::Relaxed)
                || !state.reader_receiving()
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
            foreground::set_shown(&window, should_show);

            if !should_show {
                if last_hover.is_some() {
                    last_hover = None;
                    state.broadcast_hud_hover(None);
                }
                continue;
            }

            let over_bar = cursor_over_controls(&window);
            let want_ignore = !over_bar && !DRAGGING.load(Ordering::Relaxed);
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
    let (rect, count) = COMBO_RECT.lock().ok().and_then(|g| *g)?;
    if count == 0 || rect.width <= 0.0 || rect.height <= 0.0 {
        return None;
    }
    let (cx, cy) = foreground::cursor_position()?;
    let pos = window.outer_position().ok()?;
    let scale = window.scale_factor().ok()?;
    let lx = f64::from(cx - pos.x) / scale;
    let ly = f64::from(cy - pos.y) / scale;
    if lx < rect.x || lx > rect.x + rect.width || ly < rect.y || ly > rect.y + rect.height {
        return None;
    }
    let ratio = ((lx - rect.x) / rect.width).clamp(0.0, 0.9999);
    Some(((ratio * count as f64).floor() as usize).min(count - 1))
}

fn cursor_over_controls(window: &WebviewWindow) -> bool {
    let rect = CONTROLS_RECT.lock().ok().and_then(|g| *g);
    let (Some(rect), Some((cx, cy)), Ok(pos), Ok(scale)) = (
        rect,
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
    title.to_ascii_lowercase().contains("wakfu")
}

/// Wakfu runs as `jre\bin\javaw.exe` inside its install folder for both
/// Ankama (`...\Ankama\Wakfu`) and Steam (`...\steamapps\common\Wakfu`).
fn is_wakfu_executable(path: &str) -> bool {
    let path = path.to_ascii_lowercase().replace('/', "\\");
    path.contains("\\wakfu\\") || path.ends_with("\\wakfu.exe")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wakfu_window_is_recognized_by_title_or_install_path() {
        assert!(is_wakfu_title("WAKFU"));
        assert!(is_wakfu_title("Jalató - Wakfu"));
        assert!(!is_wakfu_title("Elioscope"));
        assert!(is_wakfu_executable(r"D:\SteamLibrary\steamapps\common\Wakfu\jre\bin\javaw.exe"));
        assert!(is_wakfu_executable(r"C:\Users\a\AppData\Local\Ankama\Wakfu\jre\bin\javaw.exe"));
        assert!(!is_wakfu_executable(r"C:\Program Files\Java\bin\javaw.exe"));
    }
}

mod foreground {
    #[cfg(windows)]
    mod imp {
        use super::super::{is_wakfu_executable, is_wakfu_title};
        use tauri::WebviewWindow;
        use windows_sys::Win32::Foundation::POINT;
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetCursorPos, GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId,
            IsWindowVisible, ShowWindow, SW_HIDE, SW_SHOWNOACTIVATE,
        };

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
                let mut pid = 0u32;
                GetWindowThreadProcessId(hwnd, &mut pid);
                if pid == std::process::id() {
                    return Some(true);
                }
                if process_path(pid).is_some_and(|path| is_wakfu_executable(&path)) {
                    return Some(true);
                }
                let mut buffer = [0u16; 256];
                let len = GetWindowTextW(hwnd, buffer.as_mut_ptr(), buffer.len() as i32);
                Some(len > 0 && is_wakfu_title(&String::from_utf16_lossy(&buffer[..len as usize])))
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
