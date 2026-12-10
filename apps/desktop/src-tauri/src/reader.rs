//! Reader mode: when the mouse rests over Wakfu, read the text box the game shows there
//! (spells, pieces) with Windows OCR. Only the screen is read, like a screenshot: no game
//! memory, no keyboard, nothing sent to the game. Off until the player turns it on.

use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

static ENABLED: AtomicBool = AtomicBool::new(false);

/// How long the mouse must stay still before reading. Short on purpose: if the game's
/// box was not up yet, the same spot is read again (see `MAX_TRIES`).
const REST: Duration = Duration::from_millis(250);
/// How often the cursor is checked.
const POLL: Duration = Duration::from_millis(50);
/// Reads of one resting place while it shows no box (the box takes a moment to open).
const MAX_TRIES: u8 = 3;
/// A game box has at least this many text lines; fewer is the ground, a name or a button.
const BOX_LINES: usize = 3;
/// Region read around the cursor: the game opens its box to either side.
const HALF_WIDTH: i32 = 560;
// Tall weapon tooltips can open upwards from an inventory slot, with the header far above it.
const ABOVE: i32 = 460;
const BELOW: i32 = 620;

#[derive(Clone, Serialize, Deserialize, Default)]
struct Saved {
    enabled: bool,
}

fn file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|dir| dir.join("reader.json"))
}

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
pub struct ReadLine {
    pub text: String,
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    /// "orange" on shard lines of an item box.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tint: Option<String>,
    /// Element icons after «73 Dominio» (0 fire, 1 water, 2 earth, 3 air). Without this
    /// field serde dropped them and the player had to pick the elements by hand.
    #[serde(
        default,
        deserialize_with = "one_or_many",
        skip_serializing_if = "Vec::is_empty"
    )]
    pub elements: Vec<u8>,
}

/// PowerShell 5.1 may write a one-item array as a bare number.
fn one_or_many<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<Vec<u8>, D::Error> {
    let value = serde_json::Value::deserialize(deserializer)?;
    Ok(match value {
        serde_json::Value::Array(items) => items
            .iter()
            .filter_map(|item| item.as_u64())
            .filter(|n| *n < 4)
            .map(|n| n as u8)
            .collect(),
        serde_json::Value::Number(n) => n.as_u64().filter(|n| *n < 4).map(|n| vec![n as u8]).unwrap_or_default(),
        _ => Vec::new(),
    })
}

#[derive(Clone, Serialize, Debug)]
pub struct ReadEvent {
    pub cursor: (i32, i32),
    pub lines: Vec<ReadLine>,
    /// Socket colours of an item box, in order: 1 red, 2 green, 3 blue, 4 any.
    pub sockets: Vec<u8>,
}

#[derive(Debug, Default, PartialEq)]
pub struct Read {
    pub lines: Vec<ReadLine>,
    pub sockets: Vec<u8>,
}

pub fn parse_read(raw: &str) -> Read {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum OneOrMany {
        Many(Vec<ReadLine>),
        One(ReadLine),
    }
    #[derive(Deserialize)]
    struct Raw {
        #[serde(default)]
        lines: Option<OneOrMany>,
        #[serde(default)]
        sockets: Option<OneOrManyByte>,
    }
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum OneOrManyByte {
        Many(Vec<u8>),
        One(u8),
    }
    let raw = serde_json::from_str::<Raw>(raw.trim()).ok();
    let sockets = match raw.as_ref().and_then(|r| r.sockets.as_ref()) {
        Some(OneOrManyByte::Many(list)) => list.clone(),
        Some(OneOrManyByte::One(one)) => vec![*one],
        None => Vec::new(),
    }
    .into_iter()
    .filter(|color| (1..=4).contains(color))
    .take(4)
    .collect();
    let lines = match raw.and_then(|r| r.lines) {
        Some(OneOrMany::Many(lines)) => lines,
        Some(OneOrMany::One(line)) => vec![line],
        None => Vec::new(),
    }
    .into_iter()
    .filter(|line| !line.text.trim().is_empty())
    .take(80)
    .map(|mut line| {
        line.text = line.text.chars().take(200).collect();
        line
    })
    .collect();
    Read { lines, sockets }
}

pub fn init(app: &AppHandle) {
    let saved: Saved = file(app)
        .and_then(|path| std::fs::read_to_string(path).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default();
    ENABLED.store(saved.enabled, Ordering::SeqCst);
    let app = app.clone();
    std::thread::spawn(move || watch(app));
}

#[tauri::command]
pub fn reader_enabled() -> bool {
    ENABLED.load(Ordering::SeqCst)
}

#[tauri::command]
pub fn reader_set_enabled(app: AppHandle, enabled: bool) -> bool {
    ENABLED.store(enabled, Ordering::SeqCst);
    if let Some(path) = file(&app) {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(path, serde_json::to_string(&Saved { enabled }).unwrap_or_default());
    }
    enabled
}

#[cfg(windows)]
fn watch(app: AppHandle) {
    use crate::combat::ingame_window::foreground;
    let mut worker: Option<Worker> = None;
    let mut last_pos: Option<(i32, i32)> = None;
    let mut still_since = Instant::now();
    let mut read_at: Option<(i32, i32)> = None;
    let mut tries: u8 = 0;
    loop {
        std::thread::sleep(POLL);
        if !ENABLED.load(Ordering::SeqCst) {
            // Free the OCR process while the reader is off.
            worker = None;
            continue;
        }
        // Start the OCR process as soon as the reader is on, with one throwaway read:
        // the very first read of a fresh process always came back empty.
        if worker.is_none() {
            worker = Worker::start();
            if let Some(w) = worker.as_mut() {
                let _ = w.read((0, 0, 64, 64));
            }
        }
        let Some(pos) = foreground::cursor_position() else { continue };
        if last_pos.is_none_or(|p| (p.0 - pos.0).abs() + (p.1 - pos.1).abs() > 3) {
            last_pos = Some(pos);
            still_since = Instant::now();
            continue;
        }
        if still_since.elapsed() < REST {
            continue;
        }
        let same_spot = read_at.is_some_and(|p| (p.0 - pos.0).abs() + (p.1 - pos.1).abs() <= 12);
        if !same_spot {
            tries = 0;
        }
        // One box read per resting place; a spot with no box yet is tried a few times.
        if tries >= MAX_TRIES {
            continue;
        }
        if !wakfu_in_front() {
            continue;
        }
        read_at = Some(pos);
        let Some(w) = worker.as_mut() else { continue };
        let region = (pos.0 - HALF_WIDTH, pos.1 - ABOVE, HALF_WIDTH * 2, ABOVE + BELOW);
        match w.read(region) {
            Some(read) if read.lines.len() >= BOX_LINES => {
                tries = MAX_TRIES;
                let _ = app.emit("reader:read", ReadEvent { cursor: pos, lines: read.lines, sockets: read.sockets });
            }
            Some(_) => {
                tries += 1;
                // Wait another rest before trying the same spot again.
                still_since = Instant::now();
            }
            None => worker = None,
        }
    }
}

#[cfg(not(windows))]
fn watch(_app: AppHandle) {}

#[cfg(windows)]
fn wakfu_in_front() -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    static CACHE: std::sync::Mutex<Option<(isize, bool)>> = std::sync::Mutex::new(None);
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return false;
        }
        let mut cache = CACHE.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Some((cached, answer)) = *cache {
            if cached == hwnd as isize {
                return answer;
            }
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, &mut pid);
        let answer = pid != std::process::id()
            && crate::combat::log_reader::executable_path(pid)
                .is_some_and(|path| crate::combat::ingame_window::is_wakfu_executable(&path.to_string_lossy()));
        *cache = Some((hwnd as isize, answer));
        answer
    }
}

/// Window that draws a glow around the box just read, over Wakfu. It never takes the
/// mouse or the focus, and is left out of screen captures (so the next read ignores it).
pub const FRAME_WINDOW: &str = "reader-frame";
static FRAME_GENERATION: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
/// Space between the text and the glow, in physical pixels.
const FRAME_PAD: i32 = 14;

#[derive(Clone, Copy, Deserialize)]
pub struct FrameRect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

pub fn show_frame(app: &AppHandle, rect: FrameRect, ok: bool) {
    use crate::combat::ingame_window::foreground;
    use tauri::{PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};
    if rect.w < 8 || rect.h < 8 || rect.w > 4000 || rect.h > 4000 {
        return;
    }
    let window = match app.get_webview_window(FRAME_WINDOW) {
        Some(window) => window,
        None => {
            let Ok(window) = WebviewWindowBuilder::new(app, FRAME_WINDOW, WebviewUrl::App("reader-frame.html".into()))
                .title("Elioscope lector")
                .decorations(false)
                .transparent(true)
                .shadow(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .resizable(false)
                .focused(false)
                .focusable(false)
                .visible(false)
                .build()
            else {
                return;
            };
            let _ = window.set_ignore_cursor_events(true);
            foreground::set_capturable(&window, false);
            window
        }
    };
    let _ = window.set_position(PhysicalPosition::new(rect.x - FRAME_PAD, rect.y - FRAME_PAD));
    let _ = window.set_size(PhysicalSize::new((rect.w + FRAME_PAD * 2) as u32, (rect.h + FRAME_PAD * 2) as u32));
    foreground::set_shown(&window, true);
    let _ = window.eval(if ok { "window.elioscopeFrame && window.elioscopeFrame(true)" } else { "window.elioscopeFrame && window.elioscopeFrame(false)" });
    let generation = FRAME_GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(1500)).await;
        if FRAME_GENERATION.load(Ordering::SeqCst) == generation {
            foreground::set_shown(&window, false);
        }
    });
}

#[cfg(windows)]
struct Worker {
    child: std::process::Child,
    stdin: std::process::ChildStdin,
    stdout: BufReader<std::process::ChildStdout>,
}

#[cfg(windows)]
impl Worker {
    fn start() -> Option<Self> {
        use std::os::windows::process::CommandExt;
        use std::process::{Command, Stdio};
        let system = std::env::var_os("SystemRoot")?;
        let executable = PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
        let mut child = Command::new(executable)
            .creation_flags(0x08000000)
            .args(["-NoProfile", "-NonInteractive", "-Command", include_str!("reader-ocr.ps1")])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .ok()?;
        let stdin = child.stdin.take()?;
        let stdout = BufReader::new(child.stdout.take()?);
        Some(Self { child, stdin, stdout })
    }

    fn read(&mut self, (x, y, w, h): (i32, i32, i32, i32)) -> Option<Read> {
        writeln!(self.stdin, "{x} {y} {w} {h}").ok()?;
        self.stdin.flush().ok()?;
        let mut line = String::new();
        if self.stdout.read_line(&mut line).ok()? == 0 {
            return None;
        }
        Some(parse_read(&line))
    }
}

#[cfg(windows)]
impl Drop for Worker {
    fn drop(&mut self) {
        let _ = self.child.kill();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn worker_output_reads_one_or_many_lines_and_ignores_noise() {
        let many = r#"{"lines":[{"text":"Sangre Tatuada","x":590,"y":378,"w":160,"h":20},{"text":" ","x":0,"y":0,"w":1,"h":1}]}"#;
        assert_eq!(parse_read(many).lines.len(), 1);
        let one = r#"{"lines":{"text":"38 Dominio distancia","x":700,"y":470,"w":60,"h":12,"tint":"orange"},"sockets":[4,1,1,9]}"#;
        let read = parse_read(one);
        assert_eq!(read.lines[0].tint.as_deref(), Some("orange"));
        assert_eq!(read.sockets, vec![4, 1, 1]);
        assert_eq!(parse_read(r#"{"lines":[],"sockets":2}"#).sockets, vec![2]);
        assert!(parse_read("not json").lines.is_empty());
        let elements = r#"{"lines":[{"text":"73 Dominio 9","x":1,"y":1,"w":9,"h":9,"elements":[2,3]},{"text":"39 Resistencia","x":1,"y":20,"w":9,"h":9,"elements":1}]}"#;
        let read = parse_read(elements);
        assert_eq!(read.lines[0].elements, vec![2, 3]);
        assert_eq!(read.lines[1].elements, vec![1], "one element written as a bare number");
    }
}
