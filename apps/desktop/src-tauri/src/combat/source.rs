//! Chooses the Wakfu installation that is writing logs right now.
//!
//! Every candidate folder is tailed at the same time. A folder becomes the
//! active source when its `wakfu_chat.log` or `wakfu.log` receives complete
//! lines while Elioscope runs. Existing files, dates and a manual choice only
//! decide what is shown before the first write. Lines written by a folder that
//! is not active yet are kept for a short time, so the hit that reveals a new
//! source is still counted.

use serde::Serialize;
use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};

/// File times on Windows follow the coarse system tick (~16 ms) and can read a little earlier
/// than `SystemTime::now()`: a log written right after Elioscope started must still count as new.
const START_SLACK: Duration = Duration::from_secs(2);

use super::log_reader::{Candidate, FileState, LogTail, SourceKind, latest_log_write};

/// The active folder keeps priority while it has written within this window.
pub const QUIET_BEFORE_SWITCH: Duration = Duration::from_secs(10);
/// Lines from a folder that is not active are kept this long.
const PENDING_MAX_AGE: Duration = Duration::from_secs(30);
const PENDING_MAX_LINES: usize = 512;

pub struct WatchedSource {
    dir: PathBuf,
    kind: SourceKind,
    manual: bool,
    technical: LogTail,
    chat: LogTail,
    last_write: Option<Instant>,
    technical_lines: u64,
    chat_lines: u64,
    pending: VecDeque<(Instant, String, bool)>,
}

impl WatchedSource {
    fn new(dir: PathBuf, kind: SourceKind, manual: bool, from_start: bool) -> Self {
        let open = |name: &str| {
            let path = Some(dir.join(name));
            if from_start {
                LogTail::from_start(path)
            } else {
                LogTail::new(path)
            }
        };
        let mut technical = open("wakfu.log");
        if !from_start {
            technical.seek_to_open_fight();
        }
        Self {
            technical,
            chat: open("wakfu_chat.log"),
            dir,
            kind,
            manual,
            last_write: None,
            technical_lines: 0,
            chat_lines: 0,
            pending: VecDeque::new(),
        }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn has_files(&self) -> bool {
        self.chat.exists() || self.technical.exists()
    }

    pub fn has_error(&self) -> bool {
        self.chat.state().is_error() || self.technical.state().is_error()
    }

    pub fn chat_exists(&self) -> bool {
        self.chat.exists()
    }

    pub fn is_manual(&self) -> bool {
        self.manual
    }
}

#[derive(Default)]
pub struct Polled {
    pub technical: Vec<String>,
    pub chat: Vec<String>,
    pub switched: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceEntry {
    kind: SourceKind,
    manual: bool,
    active: bool,
    chat: FileState,
    technical: FileState,
    chat_lines: u64,
    technical_lines: u64,
    last_write_secs_ago: Option<u64>,
}

/// Path-free summary for the interface and the shared diagnostic.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceReport {
    pub candidates: usize,
    pub candidates_with_files: usize,
    /// Installations with a Wakfu client open, from the executable path only.
    pub running_clients: Vec<SourceKind>,
    pub active_kind: Option<SourceKind>,
    pub shown_kind: Option<SourceKind>,
    pub shown_manual: bool,
    pub manual_set: bool,
    /// A manual folder is set but another folder is the one receiving lines.
    pub manual_stale: bool,
    /// A folder other than the active one wrote recently.
    pub other_source_writing: bool,
    pub active_last_write_secs_ago: Option<u64>,
    pub switches: u64,
    pub dropped_lines: u64,
    pub sources: Vec<SourceEntry>,
}

pub struct SourceWatcher {
    sources: Vec<WatchedSource>,
    active: Option<usize>,
    manual: Option<PathBuf>,
    running: Vec<SourceKind>,
    initialized: bool,
    started: SystemTime,
    switches: u64,
    dropped_lines: u64,
}

fn same_dir(a: &Path, b: &Path) -> bool {
    let norm = |p: &Path| p.to_string_lossy().to_lowercase().replace('/', "\\");
    norm(a) == norm(b)
}

impl SourceWatcher {
    pub fn new() -> Self {
        Self {
            sources: Vec::new(),
            active: None,
            manual: None,
            running: Vec::new(),
            initialized: false,
            started: SystemTime::now(),
            switches: 0,
            dropped_lines: 0,
        }
    }

    /// Updates the watched folders. Files present at the first refresh are
    /// followed from their end, so history is never imported on startup.
    pub fn refresh(&mut self, manual: Option<&Path>, candidates: &[Candidate]) {
        let manual_changed = match (&self.manual, manual) {
            (Some(a), Some(b)) => !same_dir(a, b),
            (None, None) => false,
            _ => true,
        };
        let mut desired: Vec<(PathBuf, SourceKind, bool)> = Vec::new();
        if let Some(dir) = manual {
            let kind = candidates
                .iter()
                .find(|c| same_dir(&c.dir, dir))
                .map_or(SourceKind::Other, |c| c.kind);
            desired.push((dir.to_path_buf(), kind, true));
        }
        for candidate in candidates {
            if !desired.iter().any(|(dir, _, _)| same_dir(dir, &candidate.dir)) {
                desired.push((candidate.dir.clone(), candidate.kind, false));
            }
        }

        let active_dir = self.active.map(|i| self.sources[i].dir.clone());
        let mut previous = std::mem::take(&mut self.sources);
        for (dir, kind, is_manual) in desired {
            if let Some(index) = previous.iter().position(|s| same_dir(&s.dir, &dir)) {
                let mut source = previous.swap_remove(index);
                source.kind = kind;
                source.manual = is_manual;
                self.sources.push(source);
                continue;
            }
            // A folder found after startup is new unless its logs predate Elioscope.
            let from_start = self.initialized
                && !is_manual
                && latest_log_write(&dir).is_none_or(|mtime| mtime + START_SLACK >= self.started);
            self.sources.push(WatchedSource::new(dir, kind, is_manual, from_start));
        }
        self.active = active_dir.and_then(|dir| self.sources.iter().position(|s| same_dir(&s.dir, &dir)));

        if manual_changed {
            self.manual = manual.map(Path::to_path_buf);
            if let Some(dir) = manual {
                // An explicit choice applies at once; write evidence can still move it.
                self.active = self.sources.iter().position(|s| same_dir(&s.dir, dir));
            } else if self.active.is_some_and(|i| self.sources[i].last_write.is_none()) {
                self.active = None;
            }
        }
        self.initialized = true;
    }

    /// Reads every watched folder once and returns the lines of the active one.
    pub fn poll(&mut self, now: Instant) -> Polled {
        let mut wrote_now: Vec<(usize, usize)> = Vec::new();
        for (index, source) in self.sources.iter_mut().enumerate() {
            let (technical, _) = source.technical.poll_lines();
            let (chat, _) = source.chat.poll_lines();
            let count = technical.len() + chat.len();
            if count == 0 {
                continue;
            }
            source.last_write = Some(now);
            source.technical_lines += technical.len() as u64;
            source.chat_lines += chat.len() as u64;
            for line in technical {
                source.pending.push_back((now, line, false));
            }
            for line in chat {
                source.pending.push_back((now, line, true));
            }
            // No cap here: the folder that becomes active in this poll hands out everything,
            // including the rewind to an open fight (thousands of lines). The cap is applied
            // below, only to folders that stay inactive.
            wrote_now.push((index, count));
        }

        let active_quiet = self.active.is_none_or(|i| {
            self.sources[i]
                .last_write
                .is_none_or(|at| now.duration_since(at) >= QUIET_BEFORE_SWITCH)
        });
        let mut polled = Polled::default();
        if active_quiet {
            let next = wrote_now
                .iter()
                .filter(|(index, _)| Some(*index) != self.active)
                .max_by_key(|(index, count)| (self.sources[*index].manual, *count))
                .map(|(index, _)| *index);
            if let Some(index) = next {
                self.active = Some(index);
                self.switches += 1;
                polled.switched = true;
            }
        }

        for (index, source) in self.sources.iter_mut().enumerate() {
            if Some(index) == self.active {
                for (_, line, from_chat) in source.pending.drain(..) {
                    if from_chat {
                        polled.chat.push(line);
                    } else {
                        polled.technical.push(line);
                    }
                }
            } else {
                while source.pending.len() > PENDING_MAX_LINES
                    || source
                        .pending
                        .front()
                        .is_some_and(|(at, _, _)| now.duration_since(*at) > PENDING_MAX_AGE)
                {
                    source.pending.pop_front();
                    self.dropped_lines += 1;
                }
            }
        }
        polled
    }

    /// Records which installations have a client open. It only orders the
    /// folders shown before the first write; write evidence still decides.
    pub fn set_running(&mut self, kinds: Vec<SourceKind>) {
        self.running = kinds;
    }

    fn is_running_kind(&self, kind: SourceKind) -> bool {
        self.running.iter().any(|running| match running {
            SourceKind::SteamGame | SourceKind::SteamLauncher => {
                matches!(kind, SourceKind::SteamGame | SourceKind::SteamLauncher)
            }
            other => *other == kind,
        })
    }

    pub fn seek_all_to_end(&mut self) {
        for source in &mut self.sources {
            source.technical.seek_to_end();
            source.chat.seek_to_end();
            source.pending.clear();
        }
    }

    pub fn active(&self) -> Option<&WatchedSource> {
        self.active.map(|i| &self.sources[i])
    }

    /// The folder shown to the person: the active one, the manual choice, or
    /// the most recently modified folder while nothing has written yet.
    pub fn shown(&self) -> Option<&WatchedSource> {
        self.active()
            .or_else(|| self.sources.iter().find(|s| s.manual))
            .or_else(|| {
                self.sources
                    .iter()
                    .filter_map(|s| latest_log_write(&s.dir).map(|mtime| (mtime, s)))
                    .max_by_key(|(mtime, s)| (self.is_running_kind(s.kind), *mtime))
                    .map(|(_, s)| s)
            })
    }

    pub fn any_files(&self) -> bool {
        self.sources.iter().any(WatchedSource::has_files)
    }

    pub fn any_error(&self) -> bool {
        self.sources.iter().any(WatchedSource::has_error)
    }

    pub fn report(&self, now: Instant) -> SourceReport {
        let ago = |at: Option<Instant>| at.map(|at| now.duration_since(at).as_secs());
        let active = self.active();
        let shown = self.shown();
        let other_source_writing = self.sources.iter().enumerate().any(|(index, s)| {
            Some(index) != self.active
                && s.last_write
                    .is_some_and(|at| now.duration_since(at) < QUIET_BEFORE_SWITCH)
        });
        SourceReport {
            candidates: self.sources.len(),
            candidates_with_files: self.sources.iter().filter(|s| s.has_files()).count(),
            running_clients: self.running.clone(),
            active_kind: active.map(|s| s.kind),
            shown_kind: shown.map(|s| s.kind),
            shown_manual: shown.is_some_and(|s| s.manual),
            manual_set: self.manual.is_some(),
            manual_stale: self.manual.is_some()
                && active.is_some_and(|s| !s.manual && s.last_write.is_some()),
            other_source_writing,
            active_last_write_secs_ago: active.and_then(|s| ago(s.last_write)),
            switches: self.switches,
            dropped_lines: self.dropped_lines,
            sources: self
                .sources
                .iter()
                .enumerate()
                .filter(|(_, s)| s.manual || s.has_files() || s.has_error())
                .map(|(index, s)| SourceEntry {
                    kind: s.kind,
                    manual: s.manual,
                    active: Some(index) == self.active,
                    chat: s.chat.state(),
                    technical: s.technical.state(),
                    chat_lines: s.chat_lines,
                    technical_lines: s.technical_lines,
                    last_write_secs_ago: ago(s.last_write),
                })
                .collect(),
        }
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::fs::{self, OpenOptions};
    use std::io::Write;

    pub fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "elioscope-test-{name}-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(SystemTime::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    pub fn append(path: &Path, text: &str) {
        let mut file = OpenOptions::new().create(true).append(true).open(path).unwrap();
        file.write_all(text.as_bytes()).unwrap();
    }

    pub const OLD_HIT: &str = "11:00:00,000 - [Información (combate)] Viejo: -999 PdV (Fuego)\n";
    pub const HIT: &str = "12:05:01,200 - [Información (combate)] Jalató: -120 PdV (Fuego)\n";
    pub const TECH_HIT: &str =
        " INFO 12:05:01,200 [AWT-EventQueue-0] (aOr:123) - [Información (combate)] Jalató: -120 PdV (Fuego)\n";

    /// Two simulated installations: Ankama with history and Steam (Zaapi).
    pub struct TwoInstalls {
        pub ankama: PathBuf,
        pub steam: PathBuf,
        pub candidates: Vec<Candidate>,
    }

    pub fn two_installs(name: &str, steam_exists: bool) -> TwoInstalls {
        let root = scratch(name);
        let ankama = root.join("zaap/gamesLogs/wakfu/logs");
        let steam = root.join("zaapi/gamesLogs/wakfu/logs");
        fs::create_dir_all(&ankama).unwrap();
        append(&ankama.join("wakfu_chat.log"), OLD_HIT);
        append(&ankama.join("wakfu.log"), " INFO 11:00:00,000 [main] (a:1) - arranque\n");
        if steam_exists {
            fs::create_dir_all(&steam).unwrap();
            append(&steam.join("wakfu_chat.log"), OLD_HIT);
            append(&steam.join("wakfu.log"), " INFO 11:00:00,000 [main] (a:1) - arranque\n");
        }
        let candidates = vec![
            Candidate { dir: ankama.clone(), kind: SourceKind::Ankama },
            Candidate { dir: steam.clone(), kind: SourceKind::SteamLauncher },
        ];
        TwoInstalls { ankama, steam, candidates }
    }

    #[test]
    fn steam_write_wins_over_a_newer_ankama_file_and_history_is_not_imported() {
        let setup = two_installs("steam-active", true);
        let mut watcher = SourceWatcher::new();
        watcher.refresh(None, &setup.candidates);
        let start = Instant::now();
        assert!(watcher.poll(start).chat.is_empty(), "no history on startup");
        assert!(watcher.active().is_none(), "existing files are not evidence");

        append(&setup.steam.join("wakfu_chat.log"), HIT);
        let polled = watcher.poll(start + Duration::from_millis(250));
        assert!(polled.switched);
        assert_eq!(polled.chat, [HIT.trim_end()]);
        assert_eq!(watcher.report(start).active_kind, Some(SourceKind::SteamLauncher));
    }

    #[test]
    fn a_burst_bigger_than_the_queue_cap_reaches_the_active_folder_whole() {
        // Restarting mid-fight rewinds to the fight start: thousands of lines in one poll.
        // They used to be cut to the last 512, so the fight lost its beginning.
        let setup = two_installs("burst", true);
        let mut watcher = SourceWatcher::new();
        watcher.refresh(None, &setup.candidates);
        let start = Instant::now();
        watcher.poll(start);
        append(&setup.steam.join("wakfu_chat.log"), &HIT.repeat(PENDING_MAX_LINES * 4));
        let polled = watcher.poll(start + Duration::from_millis(250));
        assert_eq!(polled.chat.len(), PENDING_MAX_LINES * 4);
    }

    #[test]
    fn elioscope_started_before_wakfu_reads_the_first_hit_of_a_late_folder() {
        let setup = two_installs("late-folder", false);
        let mut watcher = SourceWatcher::new();
        watcher.refresh(None, &setup.candidates);
        let start = Instant::now();
        watcher.poll(start);
        // Steam creates its folder and first log after Elioscope opened.
        fs::create_dir_all(&setup.steam).unwrap();
        append(&setup.steam.join("wakfu.log"), TECH_HIT);
        watcher.refresh(None, &setup.candidates);
        let polled = watcher.poll(start + Duration::from_secs(2));
        assert_eq!(polled.technical, [TECH_HIT.trim_end()]);
        assert_eq!(watcher.active().map(|s| s.kind), Some(SourceKind::SteamLauncher));
    }

    #[test]
    fn folder_discovered_after_startup_is_read_from_its_first_line() {
        let root = scratch("discovered");
        let dir = root.join("Ankama Launcher Next/gamesLogs/wakfu/logs");
        let mut watcher = SourceWatcher::new();
        watcher.refresh(None, &[]);
        fs::create_dir_all(&dir).unwrap();
        append(&dir.join("wakfu_chat.log"), HIT);
        watcher.refresh(None, &[Candidate { dir, kind: SourceKind::Other }]);
        assert_eq!(watcher.poll(Instant::now()).chat, [HIT.trim_end()]);
    }

    #[test]
    fn inactive_manual_folder_yields_to_the_folder_that_writes() {
        let setup = two_installs("manual-stale", true);
        let mut watcher = SourceWatcher::new();
        watcher.refresh(Some(&setup.ankama), &setup.candidates);
        let start = Instant::now();
        watcher.poll(start);
        assert!(watcher.shown().is_some_and(|s| s.manual));

        append(&setup.steam.join("wakfu_chat.log"), HIT);
        let polled = watcher.poll(start + Duration::from_millis(250));
        assert_eq!(polled.chat, [HIT.trim_end()]);
        let report = watcher.report(start + Duration::from_millis(250));
        assert_eq!(report.active_kind, Some(SourceKind::SteamLauncher));
        assert!(report.manual_stale);
    }

    #[test]
    fn busy_active_folder_keeps_priority_and_the_other_first_hit_is_kept() {
        let setup = two_installs("busy", true);
        let mut watcher = SourceWatcher::new();
        watcher.refresh(None, &setup.candidates);
        let start = Instant::now();
        watcher.poll(start);
        append(&setup.ankama.join("wakfu_chat.log"), "12:00:00,000 - [Comercio] hola\n");
        watcher.poll(start + Duration::from_secs(1));
        // Steam writes while Ankama is still active: kept, not lost.
        append(&setup.steam.join("wakfu_chat.log"), HIT);
        let polled = watcher.poll(start + Duration::from_secs(2));
        assert!(polled.chat.is_empty());
        assert!(watcher.report(start + Duration::from_secs(2)).other_source_writing);
        // Ankama goes quiet, Steam writes again: the switch brings the first hit too.
        append(&setup.steam.join("wakfu_chat.log"), "12:05:20,000 - [Información (combate)] Jalató: -80 PdV (Agua)\n");
        let polled = watcher.poll(start + Duration::from_secs(12));
        assert!(polled.switched);
        assert_eq!(polled.chat.len(), 2);
        assert_eq!(polled.chat[0], HIT.trim_end());
    }

    #[test]
    fn rotation_of_the_active_log_is_followed_from_the_new_first_line() {
        let setup = two_installs("rotation", true);
        let mut watcher = SourceWatcher::new();
        watcher.refresh(None, &setup.candidates);
        let start = Instant::now();
        watcher.poll(start);
        let chat = setup.steam.join("wakfu_chat.log");
        append(&chat, HIT);
        watcher.poll(start + Duration::from_millis(250));
        // log4j renames the full file to .1 and starts a new one.
        fs::rename(&chat, setup.steam.join("wakfu_chat.log.1")).unwrap();
        let after = "12:06:00,000 - [Información (combate)] Jalató: -50 PdV (Tierra)\n";
        append(&chat, after);
        let polled = watcher.poll(start + Duration::from_millis(500));
        assert_eq!(polled.chat, [after.trim_end()]);
    }

    #[test]
    fn running_steam_client_is_shown_before_a_newer_ankama_file() {
        let setup = two_installs("running", true);
        // Ankama has the most recent file, but the open client is Steam.
        append(&setup.ankama.join("wakfu_chat.log"), "12:00:00,000 - [Comercio] hola\n");
        let hour_ago = SystemTime::now() - Duration::from_secs(3600);
        for name in ["wakfu_chat.log", "wakfu.log"] {
            fs::File::options()
                .write(true)
                .open(setup.steam.join(name))
                .unwrap()
                .set_modified(hour_ago)
                .unwrap();
        }
        let mut watcher = SourceWatcher::new();
        watcher.refresh(None, &setup.candidates);
        assert_eq!(watcher.shown().map(|s| s.kind), Some(SourceKind::Ankama));
        watcher.set_running(vec![SourceKind::SteamGame]);
        assert_eq!(watcher.shown().map(|s| s.kind), Some(SourceKind::SteamLauncher));
    }

    #[test]
    fn report_has_no_paths() {
        let setup = two_installs("report", true);
        let mut watcher = SourceWatcher::new();
        watcher.refresh(Some(&setup.ankama), &setup.candidates);
        let json = serde_json::to_string(&watcher.report(Instant::now())).unwrap();
        assert!(!json.contains("zaap"), "{json}");
        assert!(!json.contains("elioscope-test"), "{json}");
    }
}
