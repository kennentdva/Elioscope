//! Dungeon guides from wakfu.guide (a fan site, French only): in the player's browser, or in a
//! window of their own. The window shows the page translated by Google Translate's proxy
//! (`wakfu-guide.translate.goog`), which refuses to live inside another page but works as a
//! window and jumps to the dungeon's section. Only these two sites: the web side can't ask the
//! desktop to open any other address. The window is a remote page dressed with Elioscope's book
//! frame (`guide-frame.js`); its capability (`capabilities/dungeon-guide.json`) allows only
//! dragging, minimizing and closing that window, none of Elioscope's commands.

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

const GUIDE_SITES: [&str; 2] = ["https://wakfu.guide/", "https://wakfu-guide.translate.goog/"];
pub const GUIDE_WINDOW: &str = "dungeon-guide";

/// A guide address made only of plain URL characters (no quotes or spaces), so it reaches the
/// browser as one argument and nothing else.
pub fn is_guide_url(url: &str) -> bool {
    url.len() <= 400
        && GUIDE_SITES.iter().any(|site| {
            url.strip_prefix(site).is_some_and(|path| {
                path.bytes().all(|b| b.is_ascii_alphanumeric() || b"-._~/#%?=&".contains(&b))
            })
        })
}

/// The guide window, beside Wakfu and on top of it. `focus: false` when it opens by itself in a
/// fight, so the game keeps the keyboard.
#[tauri::command]
pub async fn open_dungeon_window(app: AppHandle, url: String, focus: bool) -> Result<(), String> {
    if !is_guide_url(&url) {
        return Err("Solo se abren guías de wakfu.guide.".into());
    }
    let target: tauri::Url = url.parse().map_err(|_| "Dirección de guía inválida.")?;
    let window = match app.get_webview_window(GUIDE_WINDOW) {
        Some(window) => {
            if !window.url().is_ok_and(|now| now == target) {
                window.navigate(target).map_err(|_| "No se pudo abrir la guía.")?;
            }
            window
        }
        None => WebviewWindowBuilder::new(&app, GUIDE_WINDOW, WebviewUrl::External(target))
            .title("Guía de mazmorra · wakfu.guide")
            .inner_size(560.0, 780.0)
            .min_inner_size(360.0, 360.0)
            // Elioscope's book frame instead of Windows' (`guide-frame.js`).
            .decorations(false)
            .initialization_script(include_str!("guide-frame.js"))
            .always_on_top(true)
            .focused(focus)
            // Keep the frameless window on wakfu.guide so third-party links cannot spoof the frame or break close controls.
            .on_navigation(|url| is_guide_url(url.as_str()))
            .build()
            .map_err(|e| format!("No se pudo abrir la guía: {e}"))?,
    };
    // Windows may leave it minimized (it was created without focus while Wakfu was in front, or
    // the player minimized it): bring it back every time it is asked for.
    if window.is_minimized().unwrap_or(false) {
        let _ = window.unminimize();
    }
    let _ = window.show();
    place_on_screen(&window);
    if focus {
        let _ = window.set_focus();
    }
    Ok(())
}

/// Closes the guide window when Elioscope opened it by itself and the fight is over. Answers
/// whether it was still open: `false` means the player already closed it, so it is not reopened.
#[tauri::command]
pub fn close_dungeon_window(app: AppHandle) -> bool {
    match app.get_webview_window(GUIDE_WINDOW) {
        Some(window) => window.close().is_ok(),
        None => false,
    }
}

/// Right side of its screen, where it covers the least of the fight; moved back only when it is
/// off every screen (a minimized window's -32000 spot), so a place the player chose stays.
fn place_on_screen(window: &tauri::WebviewWindow) {
    let Ok(Some(monitor)) = window.current_monitor().or_else(|_| window.primary_monitor()) else { return };
    let area = monitor.work_area();
    let size = window.outer_size().unwrap_or(tauri::PhysicalSize::new(560, 780));
    let on_screen = window.outer_position().is_ok_and(|at| {
        at.x + size.width as i32 > area.position.x && at.x < area.position.x + area.size.width as i32
            && at.y + 20 > area.position.y && at.y < area.position.y + area.size.height as i32
    });
    if on_screen {
        return;
    }
    let x = area.position.x + area.size.width as i32 - size.width as i32 - 16;
    let _ = window.set_position(tauri::PhysicalPosition::new(x.max(area.position.x), area.position.y + 40));
}

/// A Wakfu Wiki page (Guía › Misiones de Wakfu links each questline to it), plain URL characters only.
pub fn is_wiki_url(url: &str) -> bool {
    url.len() <= 300
        && url.strip_prefix("https://wakfu.wiki.gg/wiki/").is_some_and(|path| {
            !path.is_empty() && path.bytes().all(|b| b.is_ascii_alphanumeric() || b"-._~/#%()".contains(&b))
        })
}

/// Opens a guide (wakfu.guide) or wiki (wakfu.wiki.gg) page in the player's browser; nothing else.
#[tauri::command]
pub fn open_dungeon_guide(url: String) -> Result<(), String> {
    if !is_guide_url(&url) && !is_wiki_url(&url) {
        return Err("Solo se abren guías de wakfu.guide y páginas de la wiki de Wakfu.".into());
    }
    #[cfg(windows)]
    {
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        let explorer = std::path::PathBuf::from(root).join("explorer.exe");
        std::process::Command::new(explorer)
            .arg(&url)
            .spawn()
            .map(|_| ())
            .map_err(|_| "No se pudo abrir el navegador.".into())
    }
    #[cfg(not(windows))]
    {
        Err("Abrir el navegador solo está disponible en Windows.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::{is_guide_url, is_wiki_url};

    #[test]
    fn only_plain_wakfu_guide_addresses_open() {
        assert!(is_guide_url("https://wakfu.guide/donjons/171-185/#donjon-des-kannibouls"));
        assert!(is_guide_url("https://wakfu.guide/donjons/171-185/#cit%C3%A9-interdite"));
        assert!(is_guide_url("https://wakfu-guide.translate.goog/donjons/171-185/?_x_tr_sl=fr&_x_tr_tl=es&_x_tr_hl=es#donjon-des-kannibouls"));
        assert!(!is_guide_url("https://translate.goog/?u=https://evil.com"));
        assert!(is_wiki_url("https://wakfu.wiki.gg/wiki/Isla_de_prueba_(questline)"));
        assert!(!is_wiki_url("https://wakfu.wiki.gg/wiki/"));
        assert!(!is_wiki_url("https://wakfu.wiki.gg/wiki/a b"), "no spaces: one argument to the browser");
        assert!(!is_wiki_url("https://wakfu.wiki.gg/wiki/x\"&calc"));
        assert!(!is_guide_url("https://wakfu.guide.evil.com/"));
        assert!(!is_guide_url("http://wakfu.guide/donjons/"));
        assert!(!is_guide_url("https://example.com/?https://wakfu.guide/"));
        assert!(!is_guide_url("https://wakfu.guide/\" & calc"));
        assert!(!is_guide_url("https://wakfu.guide/a b"));
    }
}
