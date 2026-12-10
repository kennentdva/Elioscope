//! Lightweight local HTTP + Server-Sent Events (SSE) server for BOTH:
//! - OBS Browser Source (`http://127.0.0.1:<port>/`)
//! - Elioscope's transparent click-through in-game HUD (`http://127.0.0.1:<port>/?ingame`)
//! - Local cached icon serving (`http://127.0.0.1:<port>/icons/<kind>/<id>.png`)
//!
//! Architecture adapted from TakTik's hand-rolled tokio server (MIT, Copyright (c) 2026 Utruna).

use serde::Serialize;
use std::collections::VecDeque;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::mpsc::{channel, Receiver, Sender};

use super::hud_assets::HUD_HTML;
use super::icons::IconCatalog;

const MAX_REQUEST_HEAD_BYTES: usize = 8 * 1024;
const REQUEST_HEAD_TIMEOUT: Duration = Duration::from_secs(8);
const CLIENT_QUEUE_SIZE: usize = 128;
const KEEPALIVE_INTERVAL: Duration = Duration::from_secs(15);
const CAST_BUFFER_SIZE: usize = 16;
const HUD_HEADER: &str = "x-elioscope-hud";

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct HudRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub enum HudRequest {
    ControlsRect(Option<HudRect>),
    /// The grab handle: a press there moves the HUD even if the page never sees the click.
    DragRect(Option<HudRect>),
    ComboRect(Vec<HudRect>),
    /// `grow`: with a size chosen by resizing, grow past it for a while
    /// (the spell card) instead of being ignored.
    Size { width: f64, height: f64, grow: bool },
    CounterMode(String),
    Preset(String),
    Side(String),
    /// "compact" | "classic"
    Layout(String),
    Drag,
    Recap,
    /// Open the guide of the dungeon being fought (the web side knows which one).
    Guide,
    /// Read the enemy card shown in the Wakfu window.
    Card,
    /// Turn the automatic card reading (right click in a fight) on or off.
    AutoCard(bool),
    GripRect(Option<HudRect>),
    Resize,
    ResizeReset,
}

pub type HudHandler = Arc<dyn Fn(HudRequest) + Send + Sync>;

#[derive(Default)]
pub struct OverlayHub {
    state: Mutex<HubState>,
}

#[derive(Default)]
struct HubState {
    clients: Vec<Client>,
    last_config: Option<String>,
    last_snapshot: Option<String>,
    cast_buffer: VecDeque<String>,
    obs_off: bool,
}

struct Client {
    tx: Sender<Arc<str>>,
    ingame: bool,
}

fn sse_frame(event: &str, data: &str) -> Arc<str> {
    Arc::from(format!("event: {event}\ndata: {data}\n\n"))
}

impl OverlayHub {
    pub fn obs_client_count(&self) -> usize {
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        state.clients.retain(|c| !c.tx.is_closed());
        state.clients.iter().filter(|c| !c.ingame).count()
    }

    pub fn set_obs_enabled(&self, enabled: bool) {
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        state.obs_off = !enabled;
    }

    pub fn broadcast_config(&self, config: &impl Serialize) {
        let data = serde_json::to_string(config).unwrap_or_default();
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        state.send(sse_frame("config", &data), true);
        state.last_config = Some(data);
    }

    pub fn broadcast_snapshot(&self, snapshot: &impl Serialize) {
        let data = serde_json::to_string(snapshot).unwrap_or_default();
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        state.send(sse_frame("snapshot", &data), false);
        state.last_snapshot = Some(data);
    }

    pub fn broadcast_cast(&self, cast: &impl Serialize) {
        let data = serde_json::to_string(cast).unwrap_or_default();
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        state.send(sse_frame("cast", &data), false);
        if state.cast_buffer.len() >= CAST_BUFFER_SIZE {
            state.cast_buffer.pop_front();
        }
        state.cast_buffer.push_back(data);
    }

    pub fn clear_casts(&self) {
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        state.cast_buffer.clear();
    }

    pub fn broadcast_hover(&self, index: Option<usize>) {
        let data = serde_json::to_string(&serde_json::json!({ "index": index })).unwrap_or_default();
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        let msg = sse_frame("hover", &data);
        state.clients.retain(|client| {
            if !client.ingame {
                return !client.tx.is_closed();
            }
            client.tx.try_send(Arc::clone(&msg)).is_ok()
        });
    }

    fn subscribe(&self, ingame: bool) -> Receiver<Arc<str>> {
        let (tx, rx) = channel(CLIENT_QUEUE_SIZE);
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(cfg) = &state.last_config {
            let _ = tx.try_send(sse_frame("config", cfg));
        }
        if ingame || !state.obs_off {
            if let Some(snap) = &state.last_snapshot {
                let _ = tx.try_send(sse_frame("snapshot", snap));
            }
            for c in &state.cast_buffer {
                let _ = tx.try_send(sse_frame("cast", c));
            }
        }
        state.clients.retain(|c| !c.tx.is_closed());
        if state.clients.len() >= 16 {
            if let Some(pos) = state.clients.iter().position(|c| !c.ingame) {
                state.clients.remove(pos);
            } else {
                state.clients.remove(0);
            }
        }
        state.clients.push(Client { tx, ingame });
        rx
    }
}

impl HubState {
    fn send(&mut self, msg: Arc<str>, always_obs: bool) {
        let obs_off = self.obs_off;
        self.clients.retain(|client| {
            if !always_obs && obs_off && !client.ingame {
                return !client.tx.is_closed();
            }
            client.tx.try_send(Arc::clone(&msg)).is_ok()
        });
    }
}

pub async fn start_server(
    preferred_port: u16,
    hub: Arc<OverlayHub>,
    icons: Arc<IconCatalog>,
    hud_handler: HudHandler,
) -> Result<u16, String> {
    let listener = match TcpListener::bind(("127.0.0.1", preferred_port)).await {
        Ok(l) => l,
        Err(_) => TcpListener::bind(("127.0.0.1", 0))
            .await
            .map_err(|e| format!("No se pudo abrir el servidor local del HUD/OBS: {e}"))?,
    };
    let port = listener
        .local_addr()
        .map_err(|e| format!("No se pudo leer el puerto local: {e}"))?
        .port();

    tauri::async_runtime::spawn(async move {
        loop {
            let Ok((stream, _)) = listener.accept().await else {
                continue;
            };
            let hub = Arc::clone(&hub);
            let icons = Arc::clone(&icons);
            let handler = Arc::clone(&hud_handler);
            tauri::async_runtime::spawn(async move {
                handle_connection(stream, hub, icons, handler).await;
            });
        }
    });
    Ok(port)
}

async fn handle_connection(
    mut stream: TcpStream,
    hub: Arc<OverlayHub>,
    icons: Arc<IconCatalog>,
    hud_handler: HudHandler,
) {
    let mut buf = vec![0u8; MAX_REQUEST_HEAD_BYTES];
    let mut len = 0usize;
    let read_res = tokio::time::timeout(REQUEST_HEAD_TIMEOUT, async {
        while len < buf.len() {
            let n = stream.read(&mut buf[len..]).await.unwrap_or(0);
            if n == 0 {
                break;
            }
            len += n;
            if buf[..len].windows(4).any(|w| w == b"\r\n\r\n") {
                break;
            }
        }
    })
    .await;
    if read_res.is_err() || len == 0 {
        return;
    }
    let head = String::from_utf8_lossy(&buf[..len]);
    let mut lines = head.lines();
    let Some(first_line) = lines.next() else {
        return;
    };
    let mut parts = first_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let target = parts.next().unwrap_or("/");
    if method != "GET" {
        let _ = write_response(&mut stream, "405 Method Not Allowed", "text/plain", b"", false).await;
        return;
    }

    let headers: Vec<(&str, &str)> = lines
        .filter_map(|l| l.split_once(':').map(|(k, v)| (k.trim(), v.trim())))
        .collect();
    let has_hud_header = headers.iter().any(|(k, _)| k.eq_ignore_ascii_case(HUD_HEADER));
    // DNS rebinding: a site whose name points to 127.0.0.1 would count as "same origin" for the
    // browser. Only requests addressed to this machine by its loopback name are served.
    let host = headers.iter().find(|(k, _)| k.eq_ignore_ascii_case("host")).map(|(_, v)| *v);
    let port = stream.local_addr().map(|a| a.port()).unwrap_or(0);
    if !is_loopback_host(host, port) {
        let _ = write_response(&mut stream, "421 Misdirected Request", "text/plain", b"", false).await;
        return;
    }

    let (path, query) = target.split_once('?').unwrap_or((target, ""));

    if path == "/events" {
        let ingame = query.contains("ingame=1");
        let mut rx = hub.subscribe(ingame);
        // No CORS header: the live fight (names, damage) is read only by pages of this server.
        let headers = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\nConnection: keep-alive\r\n\r\n";
        if stream.write_all(headers.as_bytes()).await.is_err() {
            return;
        }
        loop {
            tokio::select! {
                msg = rx.recv() => {
                    let Some(frame) = msg else { break; };
                    if stream.write_all(frame.as_bytes()).await.is_err() {
                        break;
                    }
                }
                _ = tokio::time::sleep(KEEPALIVE_INTERVAL) => {
                    if stream.write_all(b": keepalive\n\n").await.is_err() {
                        break;
                    }
                }
            }
        }
        return;
    }

    if path == "/" || path == "/index.html" {
        let _ = write_response(
            &mut stream,
            "200 OK",
            "text/html; charset=utf-8",
            HUD_HTML.as_bytes(),
            false,
        )
        .await;
        return;
    }

    if let Some(rest) = path.strip_prefix("/icons/") {
        if let Some((kind, file)) = rest.split_once('/') {
            if let Some(bytes) = icons.read_cached_icon(kind, file) {
                let _ = write_response(&mut stream, "200 OK", "image/png", &bytes, true).await;
                return;
            }
        }
        let _ = write_response(&mut stream, "404 Not Found", "text/plain", b"Not found", false).await;
        return;
    }

    if path.starts_with("/hud/") {
        if !has_hud_header {
            let _ = write_response(&mut stream, "403 Forbidden", "text/plain", b"Forbidden", false).await;
            return;
        }
        let req = match path {
            "/hud/drag" => Some(HudRequest::Drag),
            "/hud/resize" => Some(HudRequest::Resize),
            "/hud/resize-reset" => Some(HudRequest::ResizeReset),
            "/hud/grip-rect" => {
                let x = param(query, "x").and_then(|v| v.parse::<f64>().ok());
                let y = param(query, "y").and_then(|v| v.parse::<f64>().ok());
                let w = param(query, "w").and_then(|v| v.parse::<f64>().ok());
                let h = param(query, "h").and_then(|v| v.parse::<f64>().ok());
                match (x, y, w, h) {
                    (Some(x), Some(y), Some(width), Some(height)) if width > 0.0 && height > 0.0 => {
                        Some(HudRequest::GripRect(Some(HudRect { x, y, width, height })))
                    }
                    _ => Some(HudRequest::GripRect(None)),
                }
            }
            "/hud/recap" => Some(HudRequest::Recap),
            "/hud/guide" => Some(HudRequest::Guide),
            "/hud/card" => Some(HudRequest::Card),
            "/hud/auto-card" => param(query, "on").map(|on| HudRequest::AutoCard(on == "1")),
            "/hud/counter" => param(query, "mode").map(HudRequest::CounterMode),
            "/hud/preset" => param(query, "name").map(HudRequest::Preset),
            "/hud/side" => param(query, "name").map(HudRequest::Side),
            "/hud/layout" => param(query, "name").map(HudRequest::Layout),
            "/hud/size" => {
                let w = param(query, "w").and_then(|v| v.parse::<f64>().ok());
                let h = param(query, "h").and_then(|v| v.parse::<f64>().ok());
                match (w, h) {
                    (Some(width), Some(height)) => Some(HudRequest::Size {
                        width,
                        height,
                        grow: param(query, "grow").is_some(),
                    }),
                    _ => None,
                }
            }
            "/hud/combo-rect" => {
                // `tiles=x,y,w,h;x,y,w,h` — one rectangle per spell tile.
                let tiles = param(query, "tiles")
                    .unwrap_or_default()
                    .split(';')
                    .filter_map(|tile| {
                        let v: Vec<f64> = tile.split(',').filter_map(|n| n.parse().ok()).collect();
                        (v.len() == 4 && v[2] > 0.0 && v[3] > 0.0)
                            .then(|| HudRect { x: v[0], y: v[1], width: v[2], height: v[3] })
                    })
                    .take(32)
                    .collect();
                Some(HudRequest::ComboRect(tiles))
            }
            "/hud/controls-rect" => {
                let x = param(query, "x").and_then(|v| v.parse::<f64>().ok());
                let y = param(query, "y").and_then(|v| v.parse::<f64>().ok());
                let w = param(query, "w").and_then(|v| v.parse::<f64>().ok());
                let h = param(query, "h").and_then(|v| v.parse::<f64>().ok());
                match (x, y, w, h) {
                    (Some(x), Some(y), Some(width), Some(height)) => {
                        Some(HudRequest::ControlsRect(Some(HudRect { x, y, width, height })))
                    }
                    _ => Some(HudRequest::ControlsRect(None)),
                }
            }
            "/hud/drag-rect" => {
                let x = param(query, "x").and_then(|v| v.parse::<f64>().ok());
                let y = param(query, "y").and_then(|v| v.parse::<f64>().ok());
                let w = param(query, "w").and_then(|v| v.parse::<f64>().ok());
                let h = param(query, "h").and_then(|v| v.parse::<f64>().ok());
                match (x, y, w, h) {
                    (Some(x), Some(y), Some(width), Some(height)) => {
                        Some(HudRequest::DragRect(Some(HudRect { x, y, width, height })))
                    }
                    _ => Some(HudRequest::DragRect(None)),
                }
            }
            _ => None,
        };
        if let Some(r) = req {
            hud_handler(r);
        }
        let _ = write_response(&mut stream, "204 No Content", "text/plain", b"", false).await;
        return;
    }

    let _ = write_response(&mut stream, "404 Not Found", "text/plain", b"Not found", false).await;
}

fn param(query: &str, key: &str) -> Option<String> {
    query.split('&').find_map(|pair| {
        let (k, v) = pair.split_once('=')?;
        (k == key).then(|| v.to_string())
    })
}

async fn write_response(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    body: &[u8],
    cors: bool,
) -> std::io::Result<()> {
    let cors_hdr = if cors { "Access-Control-Allow-Origin: *\r\n" } else { "X-Frame-Options: DENY\r\nContent-Security-Policy: frame-ancestors 'none'\r\n" };
    let header = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\n{cors_hdr}Connection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(header.as_bytes()).await?;
    if !body.is_empty() {
        stream.write_all(body).await?;
    }
    Ok(())
}

/// True when the `Host` header names this machine by a loopback name and our port. A missing
/// header (very old clients) is refused too: every browser and OBS send it.
fn is_loopback_host(host: Option<&str>, port: u16) -> bool {
    let Some(host) = host else { return false };
    let host = host.trim().to_ascii_lowercase();
    ["127.0.0.1", "localhost", "[::1]"].iter().any(|name| host == format!("{name}:{port}"))
}

#[cfg(test)]
mod host_tests {
    use super::is_loopback_host;

    #[test]
    fn only_loopback_names_with_our_port_are_served() {
        assert!(is_loopback_host(Some("127.0.0.1:4950"), 4950));
        assert!(is_loopback_host(Some("LOCALHOST:4950"), 4950));
        assert!(!is_loopback_host(Some("evil.example:4950"), 4950));
        assert!(!is_loopback_host(Some("127.0.0.1:80"), 4950));
        assert!(!is_loopback_host(Some("127.0.0.1"), 4950));
        assert!(!is_loopback_host(None, 4950));
    }
}
