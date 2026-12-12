//! Elioscope native Rust Combat Engine (adapted from TakTik MIT, Copyright (c) 2026 Utruna).
//! Coordinates real-time local log tailing, saved fights,
//! hybrid Cloud/Local icon cache, OBS Browser Source server, and transparent click-through HUD.

pub mod challenge;
pub mod enemy_card;
pub mod farm_session;
pub mod fight_recap;
pub mod game_assets;
pub mod hud_assets;
pub mod icons;
pub mod ingame_window;
pub mod log_lang;
pub mod log_reader;
pub mod overlay_server;
pub mod saved_fights;
pub mod settings;
pub mod source;
pub mod turn_tracker;
pub mod wakfu_theme;

use serde::Serialize;
use serde_json::{Value, json};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU16, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};

use icons::{IconCacheStatus, IconCatalog, PackDownloadProgress};
use log_reader::{
    Candidate, CandidateRoots, SourceKind, elioscope_data_dir, kind_for_path, path_pattern,
    selected_wakfu_logs_dir, wakfu_log_candidates,
};

/// Puts the folder learned in an earlier session first, so it is followed
/// from the first second without a wide search.
fn with_learned(settings: &CombatSettings, mut candidates: Vec<Candidate>) -> Vec<Candidate> {
    if let Some(dir) = settings.learned_log_directory.clone() {
        candidates.insert(0, Candidate { kind: kind_for_path(&dir), dir });
    }
    candidates
}
use overlay_server::{HudRequest, OverlayHub};
use saved_fights::SavedFights;
use settings::{CombatSettings, SettingsStore};
use source::SourceWatcher;
use turn_tracker::{TurnTracker, log_time_ms, log_timestamp};

const POLL_MS: u64 = 250;
const RECENT_LOG_MESSAGES: usize = 512;

fn select_log_lines(
    technical: Vec<String>,
    chat: Vec<String>,
    unmatched: &mut VecDeque<(String, bool)>,
) -> Vec<String> {
    let mut selected = Vec::new();
    for (lines, from_chat) in [(technical, false), (chat, true)] {
        for line in lines {
            let Some((prefix, record)) = line.split_once(" - [") else {
                continue;
            };
            if !from_chat
                && (record.starts_with("_FL_] fightId=") || record.starts_with("FIGHT] End fight"))
            {
                selected.push(line);
                continue;
            }
            // Technical logs include thread and logger metadata before the channel.
            let Some(timestamp) = log_timestamp(prefix) else {
                continue;
            };
            let message = format!("{timestamp} - [{record}");
            if !elioscope_core::log_parser::is_combat_log_line(&message)
                && !["Información (juego)] ", "Information (jeu)] ", "Game Log] "]
                    .iter()
                    .any(|channel| record.starts_with(channel))
            {
                continue;
            }
            // Match one occurrence from the other file, including across polls.
            if let Some(index) = unmatched.iter().position(|(other, other_from_chat)| {
                *other_from_chat != from_chat && *other == message
            }) {
                unmatched.remove(index);
                continue;
            }
            selected.push(message.clone());
            if unmatched.len() == RECENT_LOG_MESSAGES {
                unmatched.pop_front();
            }
            unmatched.push_back((message, from_chat));
        }
    }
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
    fn technical_combat_is_ingested_even_when_the_chat_file_exists() {
        let hit = "12:05:01,200 - [Información (combate)] Jalató: -120 PdV (Fuego)";
        let technical = " INFO 12:05:01,200 [AWT-EventQueue-0] (aOr:123) - [Información (combate)] Jalató: -120 PdV (Fuego)";
        let mut unmatched = VecDeque::new();
        assert_eq!(
            select_log_lines(vec![technical.into()], vec![], &mut unmatched),
            [hit]
        );
        assert!(select_log_lines(vec![], vec![hit.into()], &mut unmatched).is_empty());
    }

    /// Runs the same path as the live loop: watcher → line selection → tracker.
    fn feed(core_lines: source::Polled, unmatched: &mut VecDeque<(String, bool)>, tracker: &mut TurnTracker) {
        for line in select_log_lines(core_lines.technical, core_lines.chat, unmatched) {
            tracker.process_raw_line(&line);
        }
    }

    fn hud_value(tracker: &TurnTracker) -> Value {
        let icons = IconCatalog::load(std::path::PathBuf::from("unused-icons"));
        tracker.recorder.to_json(&icons, false, None)["fights"][0].clone()
    }

    #[test]
    fn steam_and_ankama_together_count_a_technical_hit_once_with_an_inactive_chat_file() {
        use source::tests::{TECH_HIT, append, two_installs};
        let setup = two_installs("integration-tech", true);
        let mut watcher = SourceWatcher::new();
        watcher.refresh(None, &setup.candidates);
        let mut unmatched = VecDeque::new();
        let mut tracker = TurnTracker::new();
        let start = Instant::now();
        feed(watcher.poll(start), &mut unmatched, &mut tracker);
        assert!(hud_value(&tracker).is_null(), "startup imports no history");

        // Steam chat stays silent; only the technical log receives the hit.
        append(&setup.steam.join("wakfu.log"), TECH_HIT);
        feed(watcher.poll(start + Duration::from_millis(250)), &mut unmatched, &mut tracker);
        // The mirrored chat copy arrives later and must not double the total.
        append(&setup.steam.join("wakfu_chat.log"), source::tests::HIT);
        feed(watcher.poll(start + Duration::from_millis(500)), &mut unmatched, &mut tracker);
        let fight = hud_value(&tracker);
        assert_eq!(fight["observedDamage"], 120, "{fight}");
    }

    #[test]
    fn reader_status_moves_from_waiting_to_receiving() {
        use source::tests::{HIT, append, two_installs};
        let setup = two_installs("integration-status", true);
        let mut core = Core {
            tracker: TurnTracker::new(),
            saved: SavedFights::open(setup.steam.join("saved.json")),
            settings: SettingsStore::open(setup.steam.join("settings.json")),
            watcher: SourceWatcher::new(),
            recent_casts: VecDeque::new(),
            casts_fight_id: None,
            unmatched_log_messages: VecDeque::new(),
            log_stall: LogStall::default(),
            paused: false,
            diagnostics: CombatDiagnostics::default(),
            badge_fight: None,
            live_fight: None,
        };
        core.watcher.refresh(None, &setup.candidates);
        assert_eq!(core.reader_status(), ReaderStatus::Waiting);

        append(&setup.steam.join("wakfu_chat.log"), "12:00:00,000 - [Comercio] hola\n");
        let polled = core.watcher.poll(Instant::now());
        core.diagnostics.chat_lines += polled.chat.len() as u64;
        assert_eq!(core.reader_status(), ReaderStatus::NoCombat);
        // Chat without a fight yet is normal: the HUD must not stay over the game.
        assert!(!core.reader_status().needs_attention());

        append(&setup.steam.join("wakfu_chat.log"), HIT);
        let polled = core.watcher.poll(Instant::now());
        core.diagnostics.chat_lines += polled.chat.len() as u64;
        for line in select_log_lines(polled.technical, polled.chat, &mut core.unmatched_log_messages) {
            core.tracker.process_raw_line(&line);
        }
        if core.tracker.recorder.take_changed() {
            core.diagnostics.combat_update_batches += 1;
        }
        assert_eq!(core.reader_status(), ReaderStatus::Receiving);
        let reader = core.reader_json(Instant::now());
        assert_eq!(reader["message"], "Recibiendo combate · Steam");
        assert!(!reader.to_string().contains("zaap"), "{reader}");
    }

    #[test]
    fn dungeon_ocr_can_be_disabled_and_paused_without_replaying_missed_fights() {
        let root = source::tests::scratch("dungeon-ocr-controls");
        let mut state = Core {
            tracker: TurnTracker::new(),
            saved: SavedFights::open(root.join("saved.json")),
            settings: SettingsStore::open(root.join("settings.json")),
            watcher: SourceWatcher::new(),
            recent_casts: VecDeque::new(),
            casts_fight_id: None,
            unmatched_log_messages: VecDeque::new(),
            log_stall: LogStall::default(),
            paused: false,
            diagnostics: CombatDiagnostics::default(),
            badge_fight: None,
            live_fight: None,
        };
        // Old preferences keep their original setting when the new key is missing.
        let mut legacy: CombatSettings = serde_json::from_str(r#"{"hudEnabled":false}"#).unwrap();
        assert!(legacy.auto_dungeon_badge);
        legacy.auto_dungeon_badge = false;
        state.settings.update(legacy);
        state.tracker.recorder.start(Some("test-fight".into()));
        let id = state.tracker.recorder.current_fight_id().unwrap();
        assert!(state.badge_reads_due().is_empty());

        let mut settings = state.settings.get();
        settings.auto_dungeon_badge = true;
        state.settings.update(settings);
        assert_eq!(state.badge_reads_due(), [(id, 0)]);
        assert!(state.badge_reads_due().is_empty());

        state.paused = true;
        state.tracker.recorder.finish();
        assert!(state.badge_reads_due().is_empty());
        state.paused = false;
        assert!(state.badge_reads_due().is_empty());
        state.tracker.recorder.start(Some("second-fight".into()));
        let id = state.tracker.recorder.current_fight_id().unwrap();
        assert_eq!(state.badge_reads_due(), [(id, 0)]);
        state.tracker.recorder.finish();
        assert_eq!(state.badge_reads_due(), [(id, 2_500)]);
    }

    #[test]
    fn a_new_fight_clears_the_spell_strip_of_the_previous_one() {
        let root = source::tests::scratch("casts");
        let mut core = Core {
            tracker: TurnTracker::new(),
            saved: SavedFights::open(root.join("saved.json")),
            settings: SettingsStore::open(root.join("settings.json")),
            watcher: SourceWatcher::new(),
            recent_casts: VecDeque::new(),
            casts_fight_id: None,
            unmatched_log_messages: VecDeque::new(),
            log_stall: LogStall::default(),
            paused: false,
            diagnostics: CombatDiagnostics::default(),
            badge_fight: None,
            live_fight: None,
        };
        core.tracker.process_raw_line("12:05:01,200 - [Información (combate)] Jalató: -120 PdV (Fuego)");
        assert!(!core.clear_casts_on_new_fight(), "first fight has nothing to clear");
        core.recent_casts.push_back(json!({ "spell": "Flecha" }));
        core.tracker.process_raw_line("12:05:02,000 - [Información (combate)] Jalató: -80 PdV (Fuego)");
        assert!(!core.clear_casts_on_new_fight(), "same fight keeps its spells");
        assert_eq!(core.recent_casts.len(), 1);

        core.tracker.process_raw_line(" INFO 12:05:03,000 - [FIGHT] End fight");
        core.tracker.recorder.finish();
        core.tracker.process_raw_line("12:07:00,000 - [Información (combate)] Jalató: -50 PdV (Agua)");
        assert!(core.clear_casts_on_new_fight(), "next fight clears the strip");
        assert!(core.recent_casts.is_empty());
    }

    #[test]
    fn reader_status_reports_searching_without_any_log() {
        let mut watcher = SourceWatcher::new();
        let dir = source::tests::scratch("nothing").join("zaapi/gamesLogs/wakfu/logs");
        watcher.refresh(None, &[log_reader::Candidate { dir, kind: SourceKind::SteamLauncher }]);
        let root = source::tests::scratch("nothing-settings");
        let core = Core {
            tracker: TurnTracker::new(),
            saved: SavedFights::open(root.join("saved.json")),
            settings: SettingsStore::open(root.join("settings.json")),
            watcher,
            recent_casts: VecDeque::new(),
            casts_fight_id: None,
            unmatched_log_messages: VecDeque::new(),
            log_stall: LogStall::default(),
            paused: false,
            diagnostics: CombatDiagnostics::default(),
            badge_fight: None,
            live_fight: None,
        };
        assert_eq!(core.reader_status(), ReaderStatus::Searching);
    }

    #[test]
    fn diagnostics_keep_hidden_transitions_after_the_hud_reappears() {
        let mut report = CombatDiagnostics::default();
        report.set_hud(Some(HudVisibility::OutsideCombat));
        report.set_hud(Some(HudVisibility::OutsideCombat));
        report.set_hud(Some(HudVisibility::Visible));
        report.set_hud(Some(HudVisibility::ForegroundUnrecognized));
        report.set_hud(Some(HudVisibility::Visible));
        let json = serde_json::to_value(report).unwrap();
        assert_eq!(json["hudVisibility"], "visible");
        assert_eq!(json["hiddenOutsideCombat"], 1);
        assert_eq!(json["hiddenForForeground"], 1);
    }

    #[test]
    fn a_wakfu_log_that_stops_while_the_chat_keeps_fighting_is_reported() {
        let start = Instant::now();
        let at = |secs: u64| start + Duration::from_secs(secs);
        let mut stall = LogStall::default();
        stall.note(at(0), 5, true);
        stall.note(at(100), 3, true);
        assert!(!stall.stalled(at(100)), "both logs alive");
        stall.note(at(110), 0, true);
        stall.note(at(190), 0, true);
        assert!(!stall.stalled(at(190)), "80 s: a quiet wakfu.log is not proof yet");
        stall.note(at(205), 0, true);
        assert!(stall.stalled(at(205)), "95 s of chat combat with no wakfu.log line");
        assert!(!stall.stalled(at(300)), "no combat for over a minute: nothing to warn about");
        stall.note(at(301), 2, false);
        stall.note(at(302), 0, true);
        assert!(!stall.stalled(at(302)), "wakfu.log is back (Wakfu restarted)");
        let mut quiet = LogStall::default();
        quiet.note(at(0), 0, false);
        assert!(!quiet.stalled(at(500)), "outside combat the chat says nothing about fights");
    }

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
            &mut VecDeque::new(),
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

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
enum HudVisibility {
    Visible,
    OutsideCombat,
    ForegroundUnrecognized,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct CombatDiagnostics {
    hud_visibility: Option<HudVisibility>,
    hidden_outside_combat: u64,
    hidden_for_foreground: u64,
    source_switches: u64,
    deep_searches: u64,
    deep_search_folders: u64,
    /// Where the wide search found logs, without personal data.
    deep_search_patterns: Vec<String>,
    technical_lines: u64,
    chat_lines: u64,
    selected_lines: u64,
    combat_update_batches: u64,
}

impl CombatDiagnostics {
    fn set_hud(&mut self, visibility: Option<HudVisibility>) {
        if self.hud_visibility == visibility {
            return;
        }
        self.hud_visibility = visibility;
        match visibility {
            Some(HudVisibility::OutsideCombat) => self.hidden_outside_combat += 1,
            Some(HudVisibility::ForegroundUnrecognized) => self.hidden_for_foreground += 1,
            _ => {}
        }
    }
}

/// Wakfu writes two logs: `wakfu.log` (fight start, who is an ally, turns: `[_FL_]`) and
/// `wakfu_chat.log` (casts and damage). If its ~1 MB rotation fails (e.g. another program had the
/// file open at that second), Wakfu stops writing `wakfu.log` until restarted, while the chat goes
/// on: damage still counts but turns, allies and fight boundaries are lost. Seen on 2026-12-09.
/// Stalled = combat keeps arriving by the chat for `LOG_STALL_AFTER` with no `wakfu.log` line.
#[derive(Default)]
struct LogStall {
    /// First chat combat line since the last `wakfu.log` line.
    chat_since_technical: Option<Instant>,
    last_chat_combat: Option<Instant>,
}

const LOG_STALL_AFTER: Duration = Duration::from_secs(90);

impl LogStall {
    fn note(&mut self, now: Instant, technical_lines: usize, chat_combat: bool) {
        if chat_combat {
            self.last_chat_combat = Some(now);
        }
        // A poll with wakfu.log lines proves it alive, whatever the chat brought along.
        if technical_lines > 0 {
            self.chat_since_technical = None;
        } else if chat_combat {
            self.chat_since_technical.get_or_insert(now);
        }
    }

    fn stalled(&self, now: Instant) -> bool {
        let fighting = self.last_chat_combat.is_some_and(|at| now.duration_since(at) < Duration::from_secs(60));
        fighting && self.chat_since_technical.is_some_and(|since| now.duration_since(since) >= LOG_STALL_AFTER)
    }
}

struct Core {
    tracker: TurnTracker,
    log_stall: LogStall,
    saved: SavedFights,
    settings: SettingsStore,
    watcher: SourceWatcher,
    recent_casts: VecDeque<Value>,
    /// Fight that the spell strip belongs to; a new fight clears the strip.
    casts_fight_id: Option<u64>,
    unmatched_log_messages: VecDeque<(String, bool)>,
    paused: bool,
    diagnostics: CombatDiagnostics,
    /// Fight whose dungeon badge was read at its start, and the fight in progress.
    badge_fight: Option<u64>,
    live_fight: Option<u64>,
}

/// What the live reader can prove right now, from searching to counting combat.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ReaderStatus {
    Paused,
    Searching,
    Waiting,
    Error,
    NoCombat,
    Receiving,
}

impl ReaderStatus {
    /// Only these keep the HUD up outside a fight. Paused, waiting for lines and
    /// no fight yet are normal states: the HUD hides like after any fight.
    pub fn needs_attention(self) -> bool {
        matches!(self, ReaderStatus::Searching | ReaderStatus::Error)
    }
}

fn kind_label(kind: SourceKind, manual: bool) -> &'static str {
    if manual {
        return "carpeta elegida";
    }
    match kind {
        SourceKind::Ankama => "Ankama Launcher",
        SourceKind::SteamLauncher | SourceKind::SteamGame => "Steam",
        SourceKind::Other => "otra carpeta de Wakfu",
    }
}

impl Core {
    fn reader_status(&self) -> ReaderStatus {
        if self.paused {
            return ReaderStatus::Paused;
        }
        if self.watcher.active().is_some_and(|s| s.has_error()) {
            return ReaderStatus::Error;
        }
        if self.diagnostics.chat_lines + self.diagnostics.technical_lines == 0 {
            if !self.watcher.any_files() {
                return if self.watcher.any_error() {
                    ReaderStatus::Error
                } else {
                    ReaderStatus::Searching
                };
            }
            if self.watcher.shown().is_some_and(|s| s.has_error()) {
                return ReaderStatus::Error;
            }
            return ReaderStatus::Waiting;
        }
        if self.diagnostics.combat_update_batches == 0 {
            ReaderStatus::NoCombat
        } else {
            ReaderStatus::Receiving
        }
    }

    fn reader_json(&self, now: Instant) -> Value {
        let status = self.reader_status();
        let report = self.watcher.report(now);
        let label = report
            .shown_kind
            .map_or("Wakfu", |kind| kind_label(kind, report.shown_manual));
        let message = match status {
            ReaderStatus::Paused => "Lectura pausada.".to_string(),
            ReaderStatus::Searching => {
                "Buscando Wakfu. Abre el juego desde Steam o Ankama Launcher.".to_string()
            }
            ReaderStatus::Waiting if !report.running_clients.is_empty() => {
                let client = if report.running_clients.iter().any(|kind| {
                    matches!(kind, SourceKind::SteamGame | SourceKind::SteamLauncher)
                }) {
                    "Steam"
                } else {
                    "Ankama"
                };
                format!("Wakfu ({client}) está abierto. Buscando la carpeta donde escribe; el daño aparecerá solo.")
            }
            ReaderStatus::Waiting => format!(
                "Registro encontrado ({label}). Esperando actividad de Wakfu."
            ),
            ReaderStatus::Error => format!(
                "No se puede leer el registro de Wakfu ({label}). Reinicia Wakfu o elige la carpeta a mano."
            ),
            ReaderStatus::NoCombat => {
                format!("Llegan líneas de Wakfu ({label}), sin eventos de combate todavía.")
            }
            ReaderStatus::Receiving => format!("Recibiendo combate · {label}"),
        };
        let mut warnings: Vec<String> = Vec::new();
        if report.manual_stale {
            warnings.push(format!(
                "La carpeta elegida no recibe datos. Elioscope usa la instalación que sí escribe ({label}). Pulsa «Volver a detección automática» para olvidarla."
            ));
        }
        if report.other_source_writing {
            warnings.push(
                "Otra instalación de Wakfu también está escribiendo registros. Se mantiene la que ya estaba activa."
                    .to_string(),
            );
        }
        if self.log_stall.stalled(now) {
            warnings.push(
                "Wakfu dejó de escribir wakfu.log (falló al cortar el registro). Modo de emergencia: el daño llega por el chat y se toman como aliados los de tus combates anteriores, pero faltan los turnos y los aliados nuevos. Cierra y abre Wakfu fuera de combate; Elioscope lo seguirá solo."
                    .to_string(),
            );
        }
        if let Some(secs) = report.active_last_write_secs_ago.filter(|secs| *secs >= 300) {
            warnings.push(format!(
                "Sin líneas nuevas desde hace {} min. Comprueba que Wakfu sigue abierto.",
                secs / 60
            ));
        }
        json!({
            "status": status,
            "message": message,
            "warnings": warnings,
            "source": report,
        })
    }

    /// Dungeon badge reads due now: when a fight starts, and again a moment after it
    /// ends if the start did not see the badge (it can be hidden during placement).
    fn badge_reads_due(&mut self) -> Vec<(u64, u64)> {
        let current = self.tracker.recorder.current_fight_id();
        let previous = std::mem::replace(&mut self.live_fight, current);
        if !self.dungeon_ocr_enabled() {
            return Vec::new();
        }
        let mut due = Vec::new();
        if let Some(id) = current.filter(|id| Some(*id) != self.badge_fight) {
            self.badge_fight = Some(id);
            due.push((id, 0));
        }
        if let Some(ended) = previous.filter(|id| Some(*id) != current) {
            if !self.tracker.recorder.in_dungeon(ended) {
                due.push((ended, 2_500));
            }
        }
        due
    }

    fn dungeon_ocr_enabled(&self) -> bool {
        !self.paused && self.settings.auto_dungeon_badge()
    }

    /// Entering another fight clears the spell strip of the previous one.
    /// Returns true when casts were removed.
    fn clear_casts_on_new_fight(&mut self) -> bool {
        let fight_id = self.tracker.recorder.current_fight_id();
        if fight_id.is_none() || fight_id == self.casts_fight_id {
            return false;
        }
        self.casts_fight_id = fight_id;
        let had_casts = !self.recent_casts.is_empty();
        self.recent_casts.clear();
        had_casts
    }

    fn on_source_changed(&mut self) {
        // Mirrors are paired within one installation only.
        self.unmatched_log_messages.clear();
    }
}

pub struct CombatState {
    core: Mutex<Core>,
    icons: Arc<IconCatalog>,
    pack_progress: Arc<PackDownloadProgress>,
    hub: Arc<OverlayHub>,
    overlay_port: AtomicU16,
    started: AtomicBool,
    /// Last enemy card read from the screen: `{status, card?, message?, readAt}`.
    enemy_card: Mutex<Value>,
    /// Reader-mode notice shown over Wakfu for a few seconds: (text, recognized, since).
    toast: Mutex<Option<(String, bool, Instant)>>,
    /// The fight's challenge, read from the screen when the fight starts (see `challenge.rs`).
    challenge: Mutex<ChallengeSlot>,
}

#[derive(Default)]
struct ChallengeSlot {
    /// Fight whose challenge was looked for (once per fight).
    fight: Option<u64>,
    /// `{fightId, name, goal, rules, at}` once found; the HUD shows it big for a few seconds.
    shown: Value,
    /// The install's challenge texts, read once.
    texts: Option<Arc<Vec<challenge::ChallengeText>>>,
}

/// Screen reads at the start of a fight: the challenge shows with its goal at the start and in
/// the icon's tooltip, so a few reads over ~20 s also catch a player who hovers it.
const CHALLENGE_READS: u32 = 10;
const CHALLENGE_READ_EVERY: Duration = Duration::from_secs(2);

/// How long a reader notice stays over the game.
const TOAST_FOR: Duration = Duration::from_millis(3500);

impl CombatState {
    pub fn new() -> Self {
        let data_dir = elioscope_data_dir();
        let icons = Arc::new(IconCatalog::load(data_dir.join("icon-cache")));
        let saved = SavedFights::open(data_dir.join("saved_fights.json"));
        let settings = SettingsStore::open(data_dir.join("combat_settings.json"));
        let mut watcher = SourceWatcher::new();
        let cfg = settings.get();
        icons.set_female_characters(&cfg.female_characters);
        watcher.refresh(
            cfg.log_directory.as_deref(),
            &with_learned(&cfg, wakfu_log_candidates(&CandidateRoots::from_env())),
        );

        Self {
            core: Mutex::new(Core {
                tracker: TurnTracker::new(),
                saved,
                settings,
                watcher,
                recent_casts: VecDeque::new(),
            casts_fight_id: None,
                unmatched_log_messages: VecDeque::new(),
                log_stall: LogStall::default(),
                paused: false,
                diagnostics: CombatDiagnostics::default(),
                badge_fight: None,
                live_fight: None,
            }),
            icons,
            pack_progress: Arc::new(PackDownloadProgress::default()),
            hub: Arc::new(OverlayHub::default()),
            overlay_port: AtomicU16::new(0),
            started: AtomicBool::new(false),
            enemy_card: Mutex::new(Value::Null),
            toast: Mutex::new(None),
            challenge: Mutex::new(ChallengeSlot::default()),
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

    /// Stores the HUD size chosen by resizing (`None` fits the content again)
    /// and tells the HUD and the main window.
    pub fn save_hud_size(&self, app: &AppHandle, size: Option<(u32, u32)>) {
        let updated = {
            let mut core = self.core.lock().unwrap_or_else(PoisonError::into_inner);
            core.settings.set_hud_size(size);
            core.settings.get()
        };
        self.hub.broadcast_config(&updated);
        let _ = app.emit("combat:update", self.full_state_json());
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
            "breaks": recap["breaks"],
            "devotion": recap["devotion"],
            "session": recap["session"],
            "paused": core.paused,
            "logAvailable": core.watcher.shown().is_some_and(|s| s.has_files()),
            "logSource": if core.watcher.shown().is_some_and(|s| s.chat_exists()) { "wakfu_chat.log" } else { "wakfu.log" },
            "logPath": core.watcher.shown().map(|s| s.dir().to_path_buf()),
            "reader": core.reader_json(Instant::now()),
            "turnOwner": turn_owner,
            "turnDamage": turn_damage,
            "settings": cfg,
            "obsUrl": obs_url,
            "obsClients": self.hub.obs_client_count(),
            "iconStatus": self.icons.status(&cfg.icon_mode, &self.pack_progress),
            "enemyCard": self.enemy_card.lock().unwrap_or_else(PoisonError::into_inner).clone(),
            "challenge": self.challenge.lock().unwrap_or_else(PoisonError::into_inner).shown.clone(),
        })
    }

    /// True once lines from Wakfu have produced combat updates in this session.
    /// The reader has a problem worth showing over the game: no Wakfu log found
    /// yet, or the log can't be read. Waiting for the first fight is normal.
    pub fn reader_needs_attention(&self) -> bool {
        self.core
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .reader_status()
            .needs_attention()
    }

    /// Reads the enemy card open in Wakfu. `auto` (after a right click in a
    /// fight) stays silent when no card was open, so stray clicks show nothing.
    /// Cards read in the same fight are kept by fighter name.
    pub fn read_enemy_card(&self, app: &AppHandle, auto: bool) {
        static CARD_READ_IN_FLIGHT: AtomicBool = AtomicBool::new(false);
        struct ResetGuard;
        impl Drop for ResetGuard {
            fn drop(&mut self) {
                CARD_READ_IN_FLIGHT.store(false, Ordering::Release);
            }
        }
        if CARD_READ_IN_FLIGHT.swap(true, Ordering::AcqRel) {
            return;
        }
        let guard = ResetGuard;
        let fight_id = self
            .core
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .tracker
            .recorder
            .current_fight_id();
        let previous = {
            let mut card = self.enemy_card.lock().unwrap_or_else(PoisonError::into_inner);
            if card["status"] == "reading" {
                return;
            }
            let previous = card.clone();
            if !auto {
                let mut next = previous.clone();
                if !next.is_object() {
                    next = json!({});
                }
                next["status"] = json!("reading");
                *card = next;
            }
            previous
        };
        if !auto {
            self.push_overlay_snapshot();
        }
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let _guard = guard;
            let result = enemy_card::read_enemy_card().await;
            let state = app.state::<CombatState>();
            let mut next = if previous.is_object() { previous.clone() } else { json!({}) };
            // Cards of another fight are dropped.
            if next["fightId"] != json!(fight_id) {
                next["cards"] = json!({});
                next["fightId"] = json!(fight_id);
            }
            match result {
                Ok(card) => {
                    let mut value = serde_json::to_value(&card).unwrap_or(Value::Null);
                    // What the foe had taken and how many resistance changes there were
                    // when the card was read: later damage and changes update the card.
                    {
                        let core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
                        value["damageAtRead"] = json!(core.tracker.recorder.foe_damage(&card.name));
                        value["resistChangesAtRead"] = json!(core.tracker.recorder.resist_change_count());
                    }
                    if !next["cards"].is_object() {
                        next["cards"] = json!({});
                    }
                    next["cards"][card.name.as_str()] = value.clone();
                    next["card"] = value;
                    next["status"] = json!("ok");
                    next["readAt"] = json!(saved_fights::now_ms());
                    next.as_object_mut().map(|o| o.remove("message"));
                }
                Err(_) if auto => {
                    // A right click that didn't open a card: keep everything as it was.
                    next["status"] = previous.get("status").cloned().unwrap_or(Value::Null);
                }
                Err(message) => {
                    next["status"] = json!("error");
                    next["message"] = json!(message);
                }
            }
            *state.enemy_card.lock().unwrap_or_else(PoisonError::into_inner) = next;
            state.push_overlay_snapshot();
            let _ = app.emit("combat:update", state.full_state_json());
        });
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

    /// The reader notice still on screen, if any.
    fn toast_json(&self) -> Value {
        let toast = self.toast.lock().unwrap_or_else(PoisonError::into_inner);
        match toast.as_ref() {
            Some((text, ok, since)) if since.elapsed() < TOAST_FOR => json!({ "text": text, "ok": ok }),
            _ => Value::Null,
        }
    }

    pub fn toast_visible(&self) -> bool {
        !self.toast_json().is_null()
    }

    /// Farming HUD: on, the session still active, and no fight on screen (the
    /// last one keeps the HUD for the usual seconds after it ends).
    pub fn farm_hud_visible(&self) -> bool {
        let core = self.core.lock().unwrap_or_else(PoisonError::into_inner);
        let cfg = core.settings.get();
        let now = saved_fights::now_ms();
        let (live, ended_at) = core.tracker.recorder.hud_activity_state();
        let hold_ms = i64::from(cfg.auto_hide_seconds.clamp(3, 120)) * 1000;
        cfg.farm_hud
            && !live
            && ended_at.is_none_or(|at| now.saturating_sub(at) > hold_ms)
            && core.tracker.recorder.session.is_active(now)
    }

    fn push_overlay_snapshot(&self) {
        let farm_hud = self.farm_hud_visible();
        let core = self.core.lock().unwrap_or_else(PoisonError::into_inner);
        let cfg = core.settings.get();
        let farm = if farm_hud { core.tracker.recorder.session.hud_json() } else { Value::Null };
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
        let (turn_owner, turn_id, turn_damage, turn_heal, turn_armor, turn_active) = match core
            .tracker
            .display_turn_state()
        {
            Some((owner, id, dmg, heal, armor, active)) => (Some(owner), Some(id), dmg, heal, armor, active),
            None => (None, None, 0, 0, 0, false),
        };
        let casts: Vec<Value> = core.recent_casts.iter().cloned().collect();
        let reader = core.reader_json(Instant::now());
        let core_stalled = core.log_stall.stalled(Instant::now());
        drop(core);
        let card = self.enemy_card.lock().unwrap_or_else(PoisonError::into_inner).clone();
        let toast = self.toast_json();
        let challenge = self.challenge.lock().unwrap_or_else(PoisonError::into_inner).shown.clone();

        self.hub.broadcast_snapshot(&json!({
            "fight": latest,
            "turnOwner": turn_owner,
            // The HUD's combo counts only the casts of this turn.
            "turnId": turn_id,
            "turnDamage": turn_damage,
            "turnHeal": turn_heal,
            "turnArmor": turn_armor,
            "turnActive": turn_active,
            "recentCasts": casts,
            "reader": { "status": reader["status"], "message": reader["message"] },
            "logStalled": core_stalled,
            "enemyCard": card,
            "farm": farm,
            "toast": toast,
            "challenge": challenge,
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
                HudRequest::DragRect(rect) => ingame_window::set_drag_rect(rect),
                HudRequest::ComboRect(rect) => ingame_window::set_combo_rect(rect),
                HudRequest::Size { width, height, grow } => {
                    ingame_window::fit(&app_hud, width, height, grow)
                }
                HudRequest::Drag => ingame_window::start_drag(&app_hud),
                HudRequest::GripRect(rect) => ingame_window::set_grip_rect(rect),
                HudRequest::Resize => ingame_window::start_resize(&app_hud),
                HudRequest::ResizeReset => {
                    app_hud.state::<CombatState>().save_hud_size(&app_hud, None);
                }
                HudRequest::Card => {
                    app_hud.state::<CombatState>().read_enemy_card(&app_hud, false);
                }
                HudRequest::Guide => {
                    let _ = app_hud.emit("combat:open-guide", ());
                }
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
                HudRequest::Side(side) => {
                    let state = app_hud.state::<CombatState>();
                    let mut next = state.settings();
                    next.hud_side = Some(side);
                    let updated = state
                        .core
                        .lock()
                        .unwrap_or_else(PoisonError::into_inner)
                        .settings
                        .update(next);
                    state.hub.broadcast_config(&updated);
                    let _ = app_hud.emit("combat:update", state.full_state_json());
                }
                HudRequest::AutoCard(on) => {
                    let state = app_hud.state::<CombatState>();
                    let mut next = state.settings();
                    next.auto_enemy_card = on;
                    let updated = state
                        .core
                        .lock()
                        .unwrap_or_else(PoisonError::into_inner)
                        .settings
                        .update(next);
                    state.hub.broadcast_config(&updated);
                    let _ = app_hud.emit("combat:update", state.full_state_json());
                }
                HudRequest::Layout(layout) => {
                    let state = app_hud.state::<CombatState>();
                    let mut next = state.settings();
                    next.hud_layout = layout;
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
            let mut next_asset_try = std::time::Instant::now();
            let loop_started = Instant::now();
            // Folders found by the background search, merged into every refresh.
            let discovered: Arc<Mutex<(Vec<Candidate>, Vec<String>)>> = Arc::default();
            let searching = Arc::new(AtomicBool::new(false));
            let mut last_search: Option<Instant> = None;
            let mut client_running = false;
            loop {
                let mut should_emit = false;
                let mut new_casts: Vec<Value> = Vec::new();
                let mut clear_casts = false;
                // (fight, delay ms): dungeon badge reads to run outside the lock.
                let mut badge_reads: Vec<(u64, u64)>;
                // Fight whose challenge should be looked for, outside the lock.
                let mut challenge_fight: Option<u64> = None;
                let now = Instant::now();
                // Folder discovery touches the registry and AppData; keep it outside the lock.
                // Once an active log folder is streaming, poll every 30 s instead of every 2 s.
                let candidates = (now >= next_detection).then(|| {
                    let active_now = app_for_tail
                        .state::<CombatState>()
                        .core
                        .lock()
                        .unwrap_or_else(PoisonError::into_inner)
                        .watcher
                        .active()
                        .is_some();
                    next_detection = now + Duration::from_secs(if active_now { 30 } else { 2 });
                    let mut roots = CandidateRoots::from_env();
                    roots.discovered = discovered
                        .lock()
                        .unwrap_or_else(PoisonError::into_inner)
                        .0
                        .clone();
                    // Monster pictures and class portraits come from the install in use.
                    let wanted = roots.running_installs.first().cloned();
                    let icons = &app_for_tail.state::<CombatState>().icons;
                    let loaded = icons.game_install();
                    let retry = loaded.is_none() && now >= next_asset_try;
                    if retry || (wanted.is_some() && wanted != loaded) {
                        next_asset_try = now + Duration::from_secs(60);
                        let assets = game_assets::GameAssets::load(&log_reader::wakfu_install_dirs(&roots));
                        if assets.is_loaded() {
                            icons.set_game_assets(assets);
                        }
                    }
                    (wakfu_log_candidates(&roots), roots.running_kinds())
                });
                {
                    let state = app_for_tail.state::<CombatState>();
                    let local_base = state.local_base();
                    let mut core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
                    let status_before = core.reader_status();
                    if let Some((candidates, running)) = candidates {
                        client_running = !running.is_empty();
                        let cfg = core.settings.get();
                        let candidates = with_learned(&cfg, candidates);
                        core.watcher.refresh(cfg.log_directory.as_deref(), &candidates);
                        core.watcher.set_running(running);
                        let found = discovered.lock().unwrap_or_else(PoisonError::into_inner);
                        core.diagnostics.deep_search_folders = found.0.len() as u64;
                        core.diagnostics.deep_search_patterns = found.1.clone();
                        drop(found);
                    }
                    // Wakfu is open but no folder writes: search wider in the background.
                    // With no detected client, wait longer and search less often.
                    let interval = if client_running { 120 } else { 300 };
                    if !core.paused
                        && core.watcher.active().is_none()
                        && (client_running || now.duration_since(loop_started).as_secs() >= 90)
                        && last_search.is_none_or(|at| now.duration_since(at).as_secs() >= interval)
                        && !searching.swap(true, Ordering::SeqCst)
                    {
                        last_search = Some(now);
                        core.diagnostics.deep_searches += 1;
                        let discovered = Arc::clone(&discovered);
                        let searching = Arc::clone(&searching);
                        std::thread::spawn(move || {
                            let roots = CandidateRoots::from_env();
                            let found = log_reader::deep_search(&roots);
                            let patterns = found.iter().map(|c| path_pattern(&c.dir, &roots)).collect();
                            *discovered.lock().unwrap_or_else(PoisonError::into_inner) = (found, patterns);
                            searching.store(false, Ordering::SeqCst);
                        });
                    }
                    if core.paused {
                        // Keep offsets current so resuming does not replay paused lines.
                        let _ = core.watcher.poll(now);
                    } else {
                        let prefer_local = core.settings.get().icon_mode == "local";
                        let polled = core.watcher.poll(now);
                        if polled.switched {
                            core.on_source_changed();
                            core.diagnostics.source_switches += 1;
                            should_emit = true;
                            // Remember a folder found by writes, unless it is the manual choice.
                            let learned = core
                                .watcher
                                .active()
                                .filter(|s| !s.is_manual())
                                .map(|s| s.dir().to_path_buf());
                            if let Some(dir) = learned {
                                core.settings.set_learned_log_directory(dir);
                            }
                        }
                        let (technical, chat) = (polled.technical, polled.chat);
                        let chat_combat = chat.iter().any(|line| elioscope_core::log_parser::is_combat_log_line(line));
                        core.log_stall.note(now, technical.len(), chat_combat);
                        core.diagnostics.technical_lines += technical.len() as u64;
                        core.diagnostics.chat_lines += chat.len() as u64;
                        let lines =
                            select_log_lines(technical, chat, &mut core.unmatched_log_messages);
                        core.diagnostics.selected_lines += lines.len() as u64;
                        for line in &lines {
                            let cast = core.tracker.process_raw_line(line);
                            if core.clear_casts_on_new_fight() {
                                clear_casts = true;
                                should_emit = true;
                                new_casts.clear();
                            }
                            if let Some(cast) = cast {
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
                        let learned = core.tracker.recorder.take_learned_state_spells();
                        state.icons.learn_state_spells(&learned);
                        if core.tracker.recorder.take_changed() || !new_casts.is_empty() {
                            // A change flag without lines is internal state, not combat from Wakfu.
                            if !lines.is_empty() {
                                core.diagnostics.combat_update_batches += 1;
                            }
                            should_emit = true;
                        }
                    }
                    should_emit |= core.reader_status() != status_before;
                    badge_reads = core.badge_reads_due();
                    if !core.paused && core.settings.challenge_banner() {
                        challenge_fight = core.tracker.recorder.current_fight_id();
                    }
                }
                if let Some(fight_id) = challenge_fight {
                    app_for_tail.state::<CombatState>().start_challenge_scan(&app_for_tail, fight_id);
                }
                for (fight_id, delay_ms) in badge_reads.drain(..) {
                    spawn_badge_read(app_for_tail.clone(), fight_id, delay_ms);
                }

                if should_emit {
                    let state = app_for_tail.state::<CombatState>();
                    if clear_casts {
                        state.hub.clear_casts();
                    }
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

/// Reads Wakfu's dungeon badge from outside (screen capture + OCR) and stores it
/// on the fight. Failures (no window, minimised) just leave the fight unmarked.
impl CombatState {
    /// Looks for the challenge of `fight_id` once: reads the screen a few times early in the
    /// fight and stops when it is found, the fight changes or the option is turned off.
    fn start_challenge_scan(&self, app: &AppHandle, fight_id: u64) {
        {
            let mut slot = self.challenge.lock().unwrap_or_else(PoisonError::into_inner);
            if slot.fight == Some(fight_id) {
                return;
            }
            slot.fight = Some(fight_id);
            slot.shown = Value::Null;
        }
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let state = app.state::<CombatState>();
            let texts = state.challenge_texts().await;
            if texts.is_empty() {
                return;
            }
            for attempt in 0..CHALLENGE_READS {
                tokio::time::sleep(if attempt == 0 { Duration::from_millis(1500) } else { CHALLENGE_READ_EVERY }).await;
                let still = {
                    let core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
                    !core.paused && core.settings.challenge_banner() && core.tracker.recorder.current_fight_id() == Some(fight_id)
                };
                if !still || state.challenge.lock().unwrap_or_else(PoisonError::into_inner).fight != Some(fight_id) {
                    return;
                }
                let Ok(lines) = crate::ocr::read_wakfu_lines().await else { continue };
                let Some(found) = challenge::find_challenge(&lines, &texts) else { continue };
                {
                    let mut slot = state.challenge.lock().unwrap_or_else(PoisonError::into_inner);
                    if slot.fight != Some(fight_id) {
                        return;
                    }
                    slot.shown = json!({
                        "fightId": fight_id,
                        "name": found.name,
                        "goal": found.goal,
                        "rules": found.rules,
                        "at": std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0),
                    });
                }
                state.push_overlay_snapshot();
                let _ = app.emit("combat:update", state.full_state_json());
                return;
            }
        });
    }

    async fn challenge_texts(&self) -> Arc<Vec<challenge::ChallengeText>> {
        if let Some(texts) = self.challenge.lock().unwrap_or_else(PoisonError::into_inner).texts.clone() {
            return texts;
        }
        let Some(install) = self.icons.game_install() else { return Arc::new(Vec::new()) };
        let texts = Arc::new(
            tauri::async_runtime::spawn_blocking(move || game_assets::challenge_texts(&install, "es")).await.unwrap_or_default(),
        );
        // Kept only when found: the install may show up later.
        if !texts.is_empty() {
            self.challenge.lock().unwrap_or_else(PoisonError::into_inner).texts = Some(Arc::clone(&texts));
        }
        texts
    }
}

fn spawn_badge_read(app: AppHandle, fight_id: u64, delay_ms: u64) {
    tauri::async_runtime::spawn(async move {
        if delay_ms > 0 {
            tokio::time::sleep(Duration::from_millis(delay_ms)).await;
        }
        let state = app.state::<CombatState>();
        if !state.core.lock().unwrap_or_else(PoisonError::into_inner).dungeon_ocr_enabled() {
            return;
        }
        let Ok(badge) = enemy_card::read_dungeon_badge().await else { return };
        let changed = {
            let mut core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
            core.dungeon_ocr_enabled() && core.tracker.recorder.set_dungeon(fight_id, badge.in_dungeon, badge.stasis)
        };
        if changed {
            state.push_overlay_snapshot();
            let _ = app.emit("combat:update", state.full_state_json());
        }
    });
}

#[tauri::command]
pub async fn combat_get_state(state: State<'_, CombatState>) -> Result<Value, String> {
    Ok(state.full_state_json())
}

#[tauri::command]
pub async fn combat_get_diagnostics(
    app: AppHandle,
    state: State<'_, CombatState>,
) -> Result<Value, String> {
    let window = app.get_webview_window(ingame_window::INGAME_WINDOW);
    let window_visible = window.as_ref().and_then(|window| window.is_visible().ok());
    let core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
    let settings = core.settings.get();
    let shown = core.watcher.shown();
    let source = match shown {
        Some(s) if s.chat_exists() => Some("chat"),
        Some(s) if s.has_files() => Some("technical"),
        _ => None,
    };
    let reader = core.reader_json(Instant::now());
    let active_dir = core.watcher.active().map(|s| s.dir().to_path_buf());
    let learned = settings.learned_log_directory.is_some();
    let session = serde_json::to_value(&core.diagnostics).unwrap_or(Value::Null);
    let mut report = json!({
        "appVersion": app.package_info().version.to_string(),
        "os": std::env::consts::OS,
        "hudEnabled": settings.hud_enabled,
        "hudWindowVisible": window_visible,
        "onlyOverWakfu": settings.only_over_wakfu,
        "autoHideOutOfCombat": settings.auto_hide_out_of_combat,
        "logSource": source,
        "manualLogLocation": settings.log_directory.is_some(),
        "paused": core.paused,
        "learnedLogLocation": learned,
        "readerStatus": reader["status"],
        "readerWarnings": reader["warnings"].as_array().map_or(0, Vec::len),
        "sources": reader["source"],
        "session": session,
    });
    drop(core);
    // Where Wakfu writes on this PC, without personal data. It lets the next
    // version add this layout to the fixed list for every user.
    let roots = CandidateRoots::from_env();
    report["activePathPattern"] = json!(active_dir.map(|dir| path_pattern(&dir, &roots)));
    Ok(report)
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
    let candidates = wakfu_log_candidates(&CandidateRoots::from_env());
    {
        let mut core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
        core.settings.set_log_directory(choice.clone())?;
        let candidates = with_learned(&core.settings.get(), candidates);
        core.watcher.refresh(choice.as_deref(), &candidates);
        core.on_source_changed();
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
        core.unmatched_log_messages.clear();
        core.watcher.seek_all_to_end();
    }
    state.hub.clear_casts();
    state.push_overlay_snapshot();
    let snap = state.full_state_json();
    let _ = app.emit("combat:update", snap.clone());
    Ok(snap)
}

/// Shows what reader mode just read over Wakfu, in the HUD window, for a few seconds.
#[tauri::command]
pub async fn combat_reader_toast(
    app: AppHandle,
    state: State<'_, CombatState>,
    text: String,
    ok: bool,
    rect: Option<crate::reader::FrameRect>,
) -> Result<(), String> {
    if let Some(rect) = rect {
        crate::reader::show_frame(&app, rect, ok);
    }
    let text: String = text.chars().take(80).collect();
    *state.toast.lock().unwrap_or_else(PoisonError::into_inner) = Some((text, ok, Instant::now()));
    state.push_overlay_snapshot();
    Ok(())
}

/// Starts the farming session over (kamas, XP and gathering per hour).
#[tauri::command]
pub async fn combat_reset_farm(
    app: AppHandle,
    state: State<'_, CombatState>,
) -> Result<Value, String> {
    {
        let mut core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
        core.tracker.recorder.reset_session();
    }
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

/// Marks a character as female or male; its class portrait follows.
#[tauri::command]
pub async fn combat_set_character_sex(
    app: AppHandle,
    state: State<'_, CombatState>,
    name: String,
    female: bool,
) -> Result<Value, String> {
    let list = {
        let mut core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
        core.settings.set_character_female(name.trim(), female);
        core.settings.get().female_characters
    };
    state.icons.set_female_characters(&list);
    state.push_overlay_snapshot();
    let snap = state.full_state_json();
    let _ = app.emit("combat:update", snap.clone());
    Ok(snap)
}

/// Saves the spell order planned for a character's turn; the HUD lights the next one.
#[tauri::command]
pub async fn combat_set_combo(
    app: AppHandle,
    state: State<'_, CombatState>,
    fighter: String,
    name: String,
    steps: Vec<String>,
    icons: Vec<String>,
) -> Result<Value, String> {
    let updated = {
        let mut core = state.core.lock().unwrap_or_else(PoisonError::into_inner);
        if !core.settings.set_combo(&fighter, &name, &steps, &icons) {
            return Err(format!("{fighter} ya tiene {} combos: borra uno antes de crear otro.", settings::COMBO_MAX_PER_FIGHTER));
        }
        core.settings.get()
    };
    state.hub.broadcast_config(&updated);
    let snap = state.full_state_json();
    let _ = app.emit("combat:update", snap.clone());
    Ok(snap)
}

/// Lets the HUD fit its content again after a manual resize.
#[tauri::command]
pub async fn combat_reset_hud_size(
    app: AppHandle,
    state: State<'_, CombatState>,
) -> Result<Value, String> {
    state.save_hud_size(&app, None);
    Ok(state.full_state_json())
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

/// Where the web can load class faces from the player's own Wakfu install
/// (`<base>/icons/portrait/<breed × 10 + sex>.png`), or None without an install.
/// Quest, reward and emote names of the player's Wakfu install, English (lowercase) → Spanish,
/// for Guía › Misiones. Empty without an install. Async: reading the texts takes a moment.
#[tauri::command]
pub async fn game_quest_texts(state: State<'_, CombatState>) -> Result<game_assets::QuestTexts, String> {
    let Some(install) = state.icons.game_install() else { return Ok(Default::default()) };
    Ok(tauri::async_runtime::spawn_blocking(move || game_assets::quest_texts(&install, "es")).await.unwrap_or_default())
}

/// The game's tips from the player's install (Guía › Qué hago), `[id, text]`; empty without one.
#[tauri::command]
pub async fn game_tips(state: State<'_, CombatState>) -> Result<Vec<(i64, String)>, String> {
    let Some(install) = state.icons.game_install() else { return Ok(Vec::new()) };
    Ok(tauri::async_runtime::spawn_blocking(move || game_assets::game_tips(&install, "es")).await.unwrap_or_default())
}

/// Offline translator across the player's installed Wakfu `i18n_{es,en,fr}.jar` files.
#[tauri::command]
pub async fn game_translate_search(
    state: State<'_, CombatState>,
    query: String,
) -> Result<Vec<game_assets::GameTranslation>, String> {
    let Some(install) = state.icons.game_install() else { return Ok(Vec::new()) };
    Ok(tauri::async_runtime::spawn_blocking(move || {
        game_assets::search_game_translations(&install, &query, 30)
    })
    .await
    .unwrap_or_default())
}

/// Official state/sublimation descriptions (`content.9.<state_id>`) from the player's install.
#[tauri::command]
pub async fn game_state_texts(state: State<'_, CombatState>) -> Result<std::collections::HashMap<u32, String>, String> {
    let Some(install) = state.icons.game_install() else { return Ok(Default::default()) };
    Ok(tauri::async_runtime::spawn_blocking(move || game_assets::state_texts_by_id(&install, "es"))
        .await
        .unwrap_or_default())
}

#[tauri::command]
pub fn combat_portrait_base(state: State<'_, CombatState>) -> Option<String> {
    state.icons.has_portraits().then(|| state.local_base()).flatten()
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
    const MAX_MANUAL_LOG_BYTES: usize = 25 * 1024 * 1024;
    if text.len() > MAX_MANUAL_LOG_BYTES {
        return Err("El registro manual supera el límite de 25 MB.".into());
    }
    let icons = Arc::clone(&state.icons);
    let local_icons = state.settings().icon_mode == "local";
    let local_base = state.local_base();
    tauri::async_runtime::spawn_blocking(move || {
        let mut tracker = TurnTracker::new();
        for line in text.lines() {
            tracker.process_raw_line(line);
        }
        tracker
            .recorder
            .to_json(&icons, local_icons, local_base.as_deref())
    })
    .await
    .map_err(|_| "Se interrumpió el análisis del registro manual.".to_string())
}
