//! Reads complete lines appended to the local Wakfu logs after Elioscope starts,
//! and lists the folders where a Wakfu client may write them.

use serde::Serialize;
use std::fs::{self, File};
use std::io::{ErrorKind, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

const READ_CHUNK_BYTES: usize = 256 * 1024;
const HEAD_BYTES: usize = 64;

/// What the last poll learned about one log file.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum FileState {
    Missing,
    Present,
    PermissionDenied,
    ReadError,
}

impl FileState {
    pub fn is_error(self) -> bool {
        matches!(self, Self::PermissionDenied | Self::ReadError)
    }

    fn from_io(error: &std::io::Error) -> Self {
        match error.kind() {
            ErrorKind::NotFound => Self::Missing,
            ErrorKind::PermissionDenied => Self::PermissionDenied,
            _ => Self::ReadError,
        }
    }
}

pub struct LogTail {
    path: Option<PathBuf>,
    offset: u64,
    head: Vec<u8>,
    carry: Vec<u8>,
    skip_partial: bool,
    state: FileState,
    /// Lines of the open fight that Wakfu already moved to `wakfu.log.1`; handed out on the next poll.
    prelude: Vec<String>,
}

impl LogTail {
    /// Follows the file from its current end. A missing file is read from
    /// its first byte once it appears.
    pub fn new(path: Option<PathBuf>) -> Self {
        let mut tail = Self::from_start(path);
        tail.seek_to_end();
        tail
    }

    /// Follows the file from its first byte, for files created after Elioscope
    /// started watching their folder.
    pub fn from_start(path: Option<PathBuf>) -> Self {
        let state = match path.as_deref().map(fs::metadata) {
            Some(Ok(meta)) if meta.is_file() => FileState::Present,
            Some(Err(error)) => FileState::from_io(&error),
            _ => FileState::Missing,
        };
        Self {
            path,
            offset: 0,
            head: Vec::new(),
            carry: Vec::new(),
            skip_partial: false,
            state,
            prelude: Vec::new(),
        }
    }

    pub fn exists(&self) -> bool {
        self.state == FileState::Present
    }

    pub fn state(&self) -> FileState {
        self.state
    }

    /// Reads newly appended complete UTF-8 lines.
    /// Returns `(lines, rotated_or_restarted)`.
    pub fn poll_lines(&mut self) -> (Vec<String>, bool) {
        let (mut lines, rotated) = self.poll_file();
        if !self.prelude.is_empty() {
            let mut all = std::mem::take(&mut self.prelude);
            all.append(&mut lines);
            lines = all;
        }
        (lines, rotated)
    }

    fn poll_file(&mut self) -> (Vec<String>, bool) {
        let Some(path) = self.path.clone() else {
            return (Vec::new(), false);
        };
        let meta = match fs::metadata(&path) {
            Ok(meta) if meta.is_file() => meta,
            Ok(_) => {
                self.state = FileState::Missing;
                return (Vec::new(), false);
            }
            Err(error) => {
                self.state = FileState::from_io(&error);
                return (Vec::new(), false);
            }
        };
        let len = meta.len();
        let mut file = match File::open(&path) {
            Ok(file) => file,
            Err(error) => {
                self.state = FileState::from_io(&error);
                return (Vec::new(), false);
            }
        };
        self.state = FileState::Present;

        let mut rotated = false;
        let current_head = read_head(&mut file, len);

        if len < self.offset || (!self.head.is_empty() && !current_head.starts_with(&self.head)) {
            self.offset = 0;
            self.carry.clear();
            self.skip_partial = false;
            rotated = true;
        }
        self.head = current_head;

        if len <= self.offset {
            return (Vec::new(), rotated);
        }

        let lines = self.read_from_offset(&mut file, len);
        (lines, rotated)
    }

    fn read_from_offset(&mut self, file: &mut File, len: u64) -> Vec<String> {
        if file.seek(SeekFrom::Start(self.offset)).is_err() {
            self.state = FileState::ReadError;
            return Vec::new();
        }
        let mut out = Vec::new();
        let mut buf = vec![0u8; READ_CHUNK_BYTES];
        let mut remaining = len.saturating_sub(self.offset);

        while remaining > 0 {
            let want = (remaining as usize).min(buf.len());
            let n = match file.read(&mut buf[..want]) {
                Ok(0) => break,
                Ok(n) => n,
                Err(_) => {
                    self.state = FileState::ReadError;
                    break;
                }
            };
            self.offset += n as u64;
            remaining = remaining.saturating_sub(n as u64);
            self.carry.extend_from_slice(&buf[..n]);

            while let Some(pos) = self.carry.iter().position(|&b| b == b'\n') {
                let raw: Vec<u8> = self.carry.drain(..=pos).collect();
                if self.skip_partial {
                    self.skip_partial = false;
                    continue;
                }
                if let Ok(s) = std::str::from_utf8(&raw) {
                    let trimmed = s.trim_end_matches(['\r', '\n']);
                    if !trimmed.is_empty() {
                        out.push(trimmed.to_string());
                    }
                }
            }
        }
        out
    }

    pub fn seek_to_end(&mut self) {
        let Some(path) = &self.path else { return };
        if let Ok(meta) = fs::metadata(path) {
            self.offset = meta.len();
            self.carry.clear();
            if let Ok(mut file) = File::open(path) {
                self.head = read_head(&mut file, meta.len());
                let mut last = [0];
                self.skip_partial = meta.len() > 0
                    && file.seek(SeekFrom::End(-1)).is_ok()
                    && file.read_exact(&mut last).is_ok()
                    && last[0] != b'\n';
            }
        }
    }
}

/// Bytes from the end of `wakfu.log` searched for a fight still in progress.
const OPEN_FIGHT_WINDOW: u64 = 8 * 1024 * 1024;
/// A fight without an end line older than this is a crash, not a fight in progress.
const OPEN_FIGHT_MAX_IDLE: std::time::Duration = std::time::Duration::from_secs(10 * 60);

impl LogTail {
    /// When Elioscope opens during a fight, start at that fight's first `[_FL_]`
    /// line instead of the end, so its allies and damage so far are read too.
    /// Wakfu rotates `wakfu.log` every ~1 MB: if the fight began before the rotation, its
    /// earlier lines come from `wakfu.log.1` (as a prelude on the next poll).
    /// Returns true when it moved back.
    pub fn seek_to_open_fight(&mut self) -> bool {
        let Some(path) = self.path.clone() else { return false };
        let Ok(meta) = fs::metadata(&path) else { return false };
        let recent = meta
            .modified()
            .ok()
            .and_then(|m| m.elapsed().ok())
            .is_some_and(|age| age <= OPEN_FIGHT_MAX_IDLE);
        if !recent {
            return false;
        }
        let Some((start, bytes)) = read_tail(&path, OPEN_FIGHT_WINDOW) else { return false };
        // Wakfu rotates its log every ~1 MB, often mid-fight: the start may be in `wakfu.log.1`.
        let previous_path = path.with_file_name(format!(
            "{}.1",
            path.file_name().and_then(|n| n.to_str()).unwrap_or("wakfu.log")
        ));
        let previous = read_tail(&previous_path, OPEN_FIGHT_WINDOW).map(|(_, b)| b).unwrap_or_default();
        let Some(found) = open_fight_across(&previous, &bytes) else { return false };
        self.prelude = match found.previous_start {
            Some(at) => String::from_utf8_lossy(&previous[at..])
                .lines()
                .map(|line| line.trim_end_matches('\r'))
                .filter(|line| !line.is_empty())
                .map(str::to_string)
                .collect(),
            None => Vec::new(),
        };
        self.offset = start + found.current_start as u64;
        self.carry.clear();
        self.skip_partial = false;
        true
    }
}

fn read_tail(path: &Path, window: u64) -> Option<(u64, Vec<u8>)> {
    let mut file = File::open(path).ok()?;
    let len = file.metadata().ok()?.len();
    let start = len.saturating_sub(window);
    file.seek(SeekFrom::Start(start)).ok()?;
    let mut bytes = Vec::new();
    file.take(window).read_to_end(&mut bytes).ok()?;
    Some((start, bytes))
}

/// Where an open fight starts when the log was rotated: `previous` is the end of `wakfu.log.1`,
/// `current` the end of `wakfu.log`.
#[derive(Debug, PartialEq)]
pub(crate) struct OpenFight {
    /// Line start in `previous` when the fight began before the rotation.
    pub previous_start: Option<usize>,
    /// Where to read `current` from: 0 when the fight began in `previous`.
    pub current_start: usize,
}

pub(crate) fn open_fight_across(previous: &[u8], current: &[u8]) -> Option<OpenFight> {
    const MARK: &[u8] = b"[_FL_] fightId=";
    let id_at = |bytes: &[u8], at: usize| -> Vec<u8> {
        bytes[at + MARK.len()..].iter().copied().take_while(u8::is_ascii_digit).collect()
    };
    // The fight is the last one named in the current file, else the last one of the previous file.
    let id = match rfind_bytes(current, MARK) {
        Some(at) => id_at(current, at),
        None => id_at(previous, rfind_bytes(previous, MARK)?),
    };
    if id.is_empty() {
        return None;
    }
    let end = [b"End fight with id ".as_slice(), &id].concat();
    let line = [MARK, &id, b" "].concat();
    let line_start = |bytes: &[u8], at: usize| bytes[..at].iter().rposition(|&b| b == b'\n').map_or(0, |i| i + 1);
    if find_bytes(current, &end).is_some() {
        return None;
    }
    if let Some(first) = find_bytes(previous, &line) {
        if find_bytes(&previous[first..], &end).is_some() {
            return None;
        }
        return Some(OpenFight { previous_start: Some(line_start(previous, first)), current_start: 0 });
    }
    let first = find_bytes(current, &line)?;
    Some(OpenFight { previous_start: None, current_start: line_start(current, first) })
}

/// Byte offset of the first `[_FL_]` line of the last fight, if that fight has
/// no `End fight` line after it.
// Single-file version, kept for its tests; `open_fight_across` is the one in use.
#[cfg(test)]
pub(crate) fn open_fight_start(bytes: &[u8]) -> Option<usize> {
    const MARK: &[u8] = b"[_FL_] fightId=";
    let last = rfind_bytes(bytes, MARK)?;
    let id: Vec<u8> = bytes[last + MARK.len()..].iter().copied().take_while(u8::is_ascii_digit).collect();
    if id.is_empty() {
        return None;
    }
    let end = [b"End fight with id ".as_slice(), &id].concat();
    if find_bytes(&bytes[last..], &end).is_some() {
        return None;
    }
    let first = find_bytes(bytes, &[MARK, &id, b" "].concat())?;
    Some(bytes[..first].iter().rposition(|&b| b == b'\n').map_or(0, |i| i + 1))
}

fn find_bytes(hay: &[u8], needle: &[u8]) -> Option<usize> {
    hay.windows(needle.len()).position(|w| w == needle)
}

fn rfind_bytes(hay: &[u8], needle: &[u8]) -> Option<usize> {
    hay.windows(needle.len()).rposition(|w| w == needle)
}

fn read_head(file: &mut File, len: u64) -> Vec<u8> {
    if len == 0 || file.seek(SeekFrom::Start(0)).is_err() {
        return Vec::new();
    }
    let mut buf = vec![0u8; (len as usize).min(HEAD_BYTES)];
    match file.read(&mut buf) {
        Ok(n) => {
            buf.truncate(n);
            buf
        }
        Err(_) => Vec::new(),
    }
}

pub const LOG_FILES: [&str; 2] = ["wakfu_chat.log", "wakfu.log"];

/// Which installation a log folder most likely belongs to.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SourceKind {
    /// `%APPDATA%\zaap\gamesLogs\wakfu\logs`, verified with the Ankama Launcher.
    Ankama,
    /// `%APPDATA%\zaapi\...`, the Steam build of the launcher (`Zaapi.exe`). Not verified yet.
    SteamLauncher,
    /// `<Steam library>\steamapps\common\Wakfu\preferences\logs`, verified with a
    /// Steam client (v0.1.5 report). Without the Ankama launcher the client keeps
    /// its preferences, and the `logs` folder inside them, in its install folder.
    SteamGame,
    /// Another `gamesLogs\wakfu\logs` folder found under AppData.
    Other,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Candidate {
    pub dir: PathBuf,
    pub kind: SourceKind,
}

/// Roots used to build the candidate list. Tests pass temporary folders.
#[derive(Clone, Debug, Default)]
pub struct CandidateRoots {
    pub appdata: Option<PathBuf>,
    pub local_appdata: Option<PathBuf>,
    pub steam_roots: Vec<PathBuf>,
    /// Install folders of running Wakfu clients, from their executable path.
    pub running_installs: Vec<PathBuf>,
    /// `%USERPROFILE%`, for clients that resolve `logs/` from the home folder.
    pub home: Option<PathBuf>,
    /// Folders found by the background search.
    pub discovered: Vec<Candidate>,
}

impl CandidateRoots {
    pub fn from_env() -> Self {
        Self {
            appdata: std::env::var_os("APPDATA").map(PathBuf::from),
            local_appdata: std::env::var_os("LOCALAPPDATA").map(PathBuf::from),
            steam_roots: steam_roots(),
            running_installs: process::running_wakfu_installs(),
            home: std::env::var_os("USERPROFILE").map(PathBuf::from),
            discovered: Vec::new(),
        }
    }

    /// Which installations have a Wakfu client open now.
    pub fn running_kinds(&self) -> Vec<SourceKind> {
        let mut kinds: Vec<SourceKind> = Vec::new();
        for install in &self.running_installs {
            let kind = install_kind(install);
            if !kinds.contains(&kind) {
                kinds.push(kind);
            }
        }
        kinds
    }
}

/// Best guess of the installation a log folder belongs to, from its path.
pub fn kind_for_path(path: &Path) -> SourceKind {
    let text = path.to_string_lossy().to_lowercase().replace('/', "\\");
    if text.contains("steamapps") || text.contains("\\steam\\") {
        SourceKind::SteamGame
    } else if text.contains("\\zaapi") {
        SourceKind::SteamLauncher
    } else if text.contains("\\zaap") || text.contains("\\ankama") {
        SourceKind::Ankama
    } else {
        SourceKind::Other
    }
}

/// Describes where a log folder sits without personal data, for example
/// `%APPDATA%\zaapi\gamesLogs\wakfu\logs` or `<Steam>\logs`. Used to add new
/// layouts to the fixed list for every user.
pub fn path_pattern(path: &Path, roots: &CandidateRoots) -> String {
    let norm = |p: &Path| {
        p.to_string_lossy()
            .replace('/', "\\")
            .trim_end_matches('\\')
            .to_string()
    };
    let text = norm(path);
    let lower = text.to_lowercase();
    let mut prefixes: Vec<(String, &str)> = Vec::new();
    for install in &roots.running_installs {
        prefixes.push((norm(install), "<instalación de Wakfu>"));
    }
    for library in steam_libraries(&roots.steam_roots) {
        prefixes.push((
            norm(&library.join("steamapps").join("common").join("Wakfu")),
            r"<biblioteca de Steam>\steamapps\common\Wakfu",
        ));
    }
    for root in &roots.steam_roots {
        prefixes.push((norm(root), "<Steam>"));
    }
    for (root, label) in [
        (&roots.local_appdata, "%LOCALAPPDATA%"),
        (&roots.appdata, "%APPDATA%"),
        (&roots.home, "%USERPROFILE%"),
    ] {
        if let Some(root) = root {
            prefixes.push((norm(root), label));
        }
    }
    // The longest matching prefix is the most specific description.
    prefixes.sort_by_key(|(prefix, _)| std::cmp::Reverse(prefix.len()));
    for (prefix, label) in prefixes {
        let prefix_lower = prefix.to_lowercase();
        if !prefix.is_empty()
            && (lower == prefix_lower || lower.starts_with(&format!("{prefix_lower}\\")))
        {
            return format!("{label}{}", &text[prefix.len()..]);
        }
    }
    let tail: Vec<&str> = text.rsplit('\\').take(2).collect();
    format!(
        "<otra carpeta>\\…\\{}",
        tail.into_iter().rev().collect::<Vec<_>>().join("\\")
    )
}

/// Steam installs live under `steamapps`; everything else is treated as Ankama.
pub fn install_kind(install: &Path) -> SourceKind {
    if install.to_string_lossy().to_lowercase().contains("steamapps") {
        SourceKind::SteamGame
    } else {
        SourceKind::Ankama
    }
}

/// Folders the bounded search never enters: game assets, runtime and caches.
const SKIPPED_FOLDERS: [&str; 9] = [
    "contents", "jre", "lib", "natives", "classpath", "themes", "licenses", "cache", "node_modules",
];
const SEARCH_MAX_DEPTH: usize = 4;
const SEARCH_MAX_ENTRIES: usize = 4000;

/// Finds folders holding `wakfu_chat.log` or `wakfu.log` below `root`, with a
/// depth and entry budget, for layouts that are not documented.
pub fn find_log_dirs(root: &Path) -> Vec<PathBuf> {
    let mut budget = SEARCH_MAX_ENTRIES;
    search_log_dirs(root, SEARCH_MAX_DEPTH, &mut budget, &[])
}

/// Breadth-first search that reads only folder listings and file names.
/// Symbolic links and junctions are not followed.
fn search_log_dirs(root: &Path, max_depth: usize, budget: &mut usize, extra_skip: &[&str]) -> Vec<PathBuf> {
    let mut found = Vec::new();
    let mut queue = std::collections::VecDeque::from([(root.to_path_buf(), 0usize)]);
    while let Some((dir, depth)) = queue.pop_front() {
        let Ok(entries) = fs::read_dir(&dir) else { continue };
        let mut has_log = false;
        for entry in entries.flatten() {
            if *budget == 0 {
                return found;
            }
            *budget -= 1;
            let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
            let Ok(kind) = entry.file_type() else { continue };
            if kind.is_file() && LOG_FILES.contains(&name.as_str()) {
                has_log = true;
            } else if kind.is_dir()
                && !kind.is_symlink()
                && depth < max_depth
                && !SKIPPED_FOLDERS.contains(&name.as_str())
                && !extra_skip.contains(&name.as_str())
            {
                queue.push_back((entry.path(), depth + 1));
            }
        }
        if has_log {
            found.push(dir);
        }
    }
    found
}

/// Folders that never hold Wakfu logs and are large in a user profile.
const PROFILE_SKIP: [&str; 14] = [
    "microsoft", "google", "mozilla", "packages", "temp", "code cache", "gpucache",
    ".git", "windows", "nvidia", "nvidia corporation", "discord", "spotify", "steamapps",
];
const DEEP_SEARCH_BUDGET: usize = 400_000;

/// Wide background search used when Wakfu is open but no known folder
/// receives lines. It lists folders and file names only.
pub fn deep_search(roots: &CandidateRoots) -> Vec<Candidate> {
    let mut budget = DEEP_SEARCH_BUDGET;
    let mut dirs: Vec<PathBuf> = Vec::new();
    for install in &roots.running_installs {
        dirs.extend(search_log_dirs(install, 6, &mut budget, &[]));
    }
    for library in steam_libraries(&roots.steam_roots) {
        dirs.extend(search_log_dirs(
            &library.join("steamapps").join("common").join("Wakfu"),
            6,
            &mut budget,
            &[],
        ));
    }
    for root in &roots.steam_roots {
        dirs.extend(search_log_dirs(root, 2, &mut budget, &PROFILE_SKIP));
    }
    if let Some(home) = &roots.home {
        let mut skip = PROFILE_SKIP.to_vec();
        skip.push("appdata");
        dirs.extend(search_log_dirs(home, 4, &mut budget, &skip));
    }
    for root in [&roots.appdata, &roots.local_appdata].into_iter().flatten() {
        dirs.extend(search_log_dirs(root, 6, &mut budget, &PROFILE_SKIP));
    }
    let mut out: Vec<Candidate> = Vec::new();
    for dir in dirs {
        if !out.iter().any(|c| c.dir == dir) {
            out.push(Candidate { kind: kind_for_path(&dir), dir });
        }
    }
    out
}

/// Wakfu install folder for an executable such as `...\Wakfu\jre\bin\javaw.exe`.
pub fn wakfu_install_of(executable: &Path) -> Option<PathBuf> {
    executable
        .ancestors()
        .find(|dir| {
            dir.file_name()
                .is_some_and(|name| name.to_string_lossy().eq_ignore_ascii_case("wakfu"))
        })
        .map(Path::to_path_buf)
}

/// Lists running processes and reads only their executable path. It never
/// reads process memory, environment or command line.
#[cfg(windows)]
mod process {
    use std::path::PathBuf;
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
        TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::Threading::{
        OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
    };

    pub fn executable_path(pid: u32) -> Option<PathBuf> {
        unsafe {
            let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if handle.is_null() {
                return None;
            }
            let mut buffer = [0u16; 1024];
            let mut len = buffer.len() as u32;
            let ok = QueryFullProcessImageNameW(handle, 0, buffer.as_mut_ptr(), &mut len);
            CloseHandle(handle);
            (ok != 0).then(|| PathBuf::from(String::from_utf16_lossy(&buffer[..len as usize])))
        }
    }

    pub fn running_wakfu_installs() -> Vec<PathBuf> {
        let mut out = Vec::new();
        unsafe {
            let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snapshot == INVALID_HANDLE_VALUE {
                return out;
            }
            let mut entry: PROCESSENTRY32W = std::mem::zeroed();
            entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
            let mut more = Process32FirstW(snapshot, &mut entry) != 0;
            while more {
                let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(0);
                let name = String::from_utf16_lossy(&entry.szExeFile[..len]).to_ascii_lowercase();
                if matches!(name.as_str(), "javaw.exe" | "java.exe" | "wakfu.exe")
                    && let Some(install) = executable_path(entry.th32ProcessID)
                        .as_deref()
                        .and_then(super::wakfu_install_of)
                    && !out.contains(&install)
                {
                    out.push(install);
                }
                more = Process32NextW(snapshot, &mut entry) != 0;
            }
            CloseHandle(snapshot);
        }
        out
    }
}

#[cfg(not(windows))]
mod process {
    pub fn running_wakfu_installs() -> Vec<std::path::PathBuf> {
        Vec::new()
    }
}

#[cfg(windows)]
pub use process::executable_path;

/// Is a Wakfu client running right now?
pub fn wakfu_running() -> bool {
    !process::running_wakfu_installs().is_empty()
}

fn kind_for_launcher_folder(name: &str) -> SourceKind {
    let name = name.to_ascii_lowercase();
    if name.starts_with("zaapi") {
        SourceKind::SteamLauncher
    } else if name.starts_with("zaap") {
        SourceKind::Ankama
    } else {
        SourceKind::Other
    }
}

/// Lists every folder where a Wakfu client may write `wakfu_chat.log` or `wakfu.log`.
/// Known launcher folders are listed even before they exist, so a log that appears
/// later is read from its first line.
pub fn wakfu_log_candidates(roots: &CandidateRoots) -> Vec<Candidate> {
    let mut out: Vec<Candidate> = Vec::new();
    let mut push = |dir: PathBuf, kind: SourceKind| {
        let key = dir.to_string_lossy().to_lowercase().replace('/', "\\");
        if !out
            .iter()
            .any(|c| c.dir.to_string_lossy().to_lowercase().replace('/', "\\") == key)
        {
            out.push(Candidate { dir, kind });
        }
    };

    if let Some(appdata) = &roots.appdata {
        push(appdata.join("zaap").join("gamesLogs").join("wakfu").join("logs"), SourceKind::Ankama);
        push(appdata.join("zaapi").join("gamesLogs").join("wakfu").join("logs"), SourceKind::SteamLauncher);
        push(appdata.join("zaapi"), SourceKind::SteamLauncher);
        push(
            appdata.join("zaap2/repositories/production/wakfu/windows/main/logs/logs"),
            SourceKind::Ankama,
        );
    }
    // Any other launcher folder that follows the `gamesLogs\wakfu\logs` layout.
    for root in [&roots.appdata, &roots.local_appdata].into_iter().flatten() {
        let Ok(entries) = fs::read_dir(root) else { continue };
        let mut found: Vec<(String, PathBuf)> = entries
            .flatten()
            .filter_map(|entry| {
                let dir = entry.path().join("gamesLogs").join("wakfu").join("logs");
                dir.is_dir()
                    .then(|| (entry.file_name().to_string_lossy().into_owned(), dir))
            })
            .collect();
        found.sort();
        for (name, dir) in found {
            push(dir, kind_for_launcher_folder(&name));
        }
    }
    // Install folders of Wakfu clients running right now.
    for install in &roots.running_installs {
        let kind = install_kind(install);
        push(install.join("preferences").join("logs"), kind);
        push(install.join("logs"), kind);
        for dir in find_log_dirs(install) {
            push(dir, kind);
        }
    }
    // The Steam launcher folder may use a layout other than `gamesLogs\wakfu\logs`.
    for root in [&roots.appdata, &roots.local_appdata].into_iter().flatten() {
        for dir in find_log_dirs(&root.join("zaapi")) {
            push(dir, SourceKind::SteamLauncher);
        }
    }
    // Log4j resolves `logs/` from the working folder. A client started by Steam
    // may use the Steam folder or the home folder as its working folder.
    for root in &roots.steam_roots {
        push(root.join("logs"), SourceKind::SteamGame);
    }
    if let Some(home) = &roots.home {
        push(home.join("logs"), SourceKind::Other);
    }
    for candidate in &roots.discovered {
        push(candidate.dir.clone(), candidate.kind);
    }
    for library in steam_libraries(&roots.steam_roots) {
        let game = library.join("steamapps").join("common").join("Wakfu");
        push(game.join("preferences").join("logs"), SourceKind::SteamGame);
        push(game.join("logs"), SourceKind::SteamGame);
        push(game.clone(), SourceKind::SteamGame);
    }
    out
}

/// Wakfu install folders on this PC, the running ones first.
pub fn wakfu_install_dirs(roots: &CandidateRoots) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = roots.running_installs.clone();
    if let Some(local) = &roots.local_appdata {
        out.push(local.join("Ankama").join("Wakfu"));
    }
    for library in steam_libraries(&roots.steam_roots) {
        out.push(library.join("steamapps").join("common").join("Wakfu"));
    }
    let mut unique: Vec<PathBuf> = Vec::new();
    for dir in out {
        if dir.is_dir() && !unique.contains(&dir) {
            unique.push(dir);
        }
    }
    unique
}

/// Steam roots plus every library listed in their `libraryfolders.vdf`.
fn steam_libraries(roots: &[PathBuf]) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::new();
    for root in roots {
        if !out.contains(root) {
            out.push(root.clone());
        }
        let vdf = root.join("steamapps").join("libraryfolders.vdf");
        if let Ok(text) = fs::read_to_string(vdf) {
            for path in steam_library_paths(&text) {
                if !out.contains(&path) {
                    out.push(path);
                }
            }
        }
    }
    out
}

/// Extracts `"path"  "D:\\SteamLibrary"` entries from `libraryfolders.vdf`.
pub fn steam_library_paths(vdf: &str) -> Vec<PathBuf> {
    vdf.lines()
        .filter_map(|line| {
            let parts: Vec<&str> = line.split('"').collect();
            (parts.len() >= 4 && parts[1].eq_ignore_ascii_case("path"))
                .then(|| PathBuf::from(parts[3].replace("\\\\", "\\")))
        })
        .collect()
}

fn steam_roots() -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = registry::steam_install_paths();
    for default in [r"C:\Program Files (x86)\Steam", r"C:\Program Files\Steam"] {
        let path = PathBuf::from(default);
        if path.is_dir() && !roots.contains(&path) {
            roots.push(path);
        }
    }
    roots
}

#[cfg(windows)]
mod registry {
    use std::path::PathBuf;
    use windows_sys::Win32::System::Registry::{
        HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RegGetValueW,
    };

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn read(root: HKEY, key: &str, value: &str) -> Option<PathBuf> {
        let key = wide(key);
        let value = wide(value);
        let mut buffer = [0u16; 1024];
        let mut size = (buffer.len() * 2) as u32;
        let status = unsafe {
            RegGetValueW(
                root,
                key.as_ptr(),
                value.as_ptr(),
                RRF_RT_REG_SZ,
                std::ptr::null_mut(),
                buffer.as_mut_ptr().cast(),
                &mut size,
            )
        };
        if status != 0 {
            return None;
        }
        let len = (size as usize / 2).saturating_sub(1).min(buffer.len());
        let text = String::from_utf16_lossy(&buffer[..len]);
        let text = text.trim_end_matches('\0').replace('/', "\\");
        (!text.is_empty()).then(|| PathBuf::from(text))
    }

    pub fn steam_install_paths() -> Vec<PathBuf> {
        let mut out = Vec::new();
        for (root, key, value) in [
            (HKEY_CURRENT_USER, r"Software\Valve\Steam", "SteamPath"),
            (HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath"),
            (HKEY_LOCAL_MACHINE, r"SOFTWARE\Valve\Steam", "InstallPath"),
        ] {
            if let Some(path) = read(root, key, value)
                && !out.contains(&path)
            {
                out.push(path);
            }
        }
        out
    }
}

#[cfg(not(windows))]
mod registry {
    pub fn steam_install_paths() -> Vec<std::path::PathBuf> {
        Vec::new()
    }
}

/// Folder with the most recently modified log, used by manual reads when no
/// live source has been confirmed.
pub fn default_wakfu_logs_dir() -> Option<PathBuf> {
    let candidates = wakfu_log_candidates(&CandidateRoots::from_env());
    candidates
        .iter()
        .filter_map(|candidate| latest_log_write(&candidate.dir).map(|mtime| (mtime, &candidate.dir)))
        .max_by_key(|(mtime, _)| *mtime)
        .map(|(_, path)| path.clone())
        .or_else(|| candidates.into_iter().next().map(|candidate| candidate.dir))
}

pub fn latest_log_write(dir: &Path) -> Option<std::time::SystemTime> {
    LOG_FILES
        .iter()
        .filter_map(|name| fs::metadata(dir.join(name)).ok())
        .filter(|meta| meta.is_file())
        .map(|meta| meta.modified().unwrap_or(std::time::UNIX_EPOCH))
        .max()
}

pub fn selected_wakfu_logs_dir(location: &Path) -> Result<PathBuf, String> {
    if !location.is_absolute() {
        return Err("Pega una ruta absoluta a la carpeta de Wakfu.".into());
    }
    let base = if location.is_file() {
        if !location
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| {
                LOG_FILES
                    .iter()
                    .any(|known| name.eq_ignore_ascii_case(known))
            })
        {
            return Err("Selecciona wakfu_chat.log o wakfu.log.".into());
        }
        location
            .parent()
            .ok_or("El archivo no tiene una carpeta válida.")?
    } else {
        location
    };
    [base.to_path_buf(), base.join("logs"), base.join("logs/logs"), base.join("gamesLogs/wakfu/logs")]
        .into_iter().find(|path| path.join("wakfu_chat.log").is_file() || path.join("wakfu.log").is_file())
        .ok_or_else(|| "No encontré wakfu_chat.log ni wakfu.log en esa ubicación. Abre Wakfu y busca la carpeta de registros.".into())
}

pub fn elioscope_data_dir() -> PathBuf {
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("Elioscope")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_start_of_a_fight_still_in_progress() {
        let ended = "a
 x - [_FL_] fightId=1 Wabbit breed : 1
 x - [FIGHT] End fight with id 1
";
        assert_eq!(open_fight_start(ended.as_bytes()), None);
        let open = format!("{ended}noise é
 x - [_FL_] fightId=22 Jalató breed : 1
 x - [_FL_] fightId=22 Kensra breed : 4
 dmg
");
        let at = open_fight_start(open.as_bytes()).unwrap();
        assert!(open[at..].starts_with(" x - [_FL_] fightId=22 Jalató"));
        // A later fight that ended doesn't reopen the previous one.
        let both = format!("{open} x - [FIGHT] End fight with id 22
");
        assert_eq!(open_fight_start(both.as_bytes()), None);
    }

    #[test]
    fn an_open_fight_split_by_log_rotation_is_read_from_its_start_in_the_old_file() {
        let previous = "old
 x - [_FL_] fightId=5 Kensra breed : 4
 dmg 10
";
        let current = " dmg 20
 x - [_FL_] fightId=5 Bomba breed : 3795
";
        let found = open_fight_across(previous.as_bytes(), current.as_bytes()).unwrap();
        assert_eq!(found, OpenFight { previous_start: Some(4), current_start: 0 });
        // Rotation without any fight line in the new file yet.
        let found = open_fight_across(previous.as_bytes(), b" dmg 20
").unwrap();
        assert_eq!(found.previous_start, Some(4));
        // Ended after the rotation: nothing to rewind.
        assert_eq!(open_fight_across(previous.as_bytes(), b" x - [FIGHT] End fight with id 5
"), None);
        // A fight entirely in the new file ignores the old one.
        let found = open_fight_across(previous.as_bytes(), b"x
 x - [_FL_] fightId=6 A breed : 1
").unwrap();
        assert_eq!(found, OpenFight { previous_start: None, current_start: 2 });
    }

    #[test]
    fn a_tail_opened_mid_fight_hands_out_the_rotated_part_first() {
        let dir = crate::combat::source::tests::scratch("rotated-fight");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("wakfu.log.1"), "old
 x - [_FL_] fightId=7 Kensra breed : 4
 dmg 10
").unwrap();
        fs::write(dir.join("wakfu.log"), " dmg 20
").unwrap();
        let mut tail = LogTail::new(Some(dir.join("wakfu.log")));
        assert!(tail.seek_to_open_fight());
        let (lines, _) = tail.poll_lines();
        assert_eq!(lines, vec![" x - [_FL_] fightId=7 Kensra breed : 4", " dmg 10", " dmg 20"]);
        assert!(tail.poll_lines().0.is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn candidates_cover_ankama_steam_launcher_custom_folders_and_steam_libraries() {
        let root = crate::combat::source::tests::scratch("candidates");
        let appdata = root.join("Roaming");
        let local = root.join("Local");
        let steam = root.join("Steam");
        let library = root.join("SteamLibrary");
        fs::create_dir_all(appdata.join("zaap/gamesLogs/wakfu/logs")).unwrap();
        fs::create_dir_all(appdata.join("Ankama Launcher Next/gamesLogs/wakfu/logs")).unwrap();
        fs::create_dir_all(local.join("zaapi-beta/gamesLogs/wakfu/logs")).unwrap();
        fs::create_dir_all(steam.join("steamapps")).unwrap();
        fs::create_dir_all(library.join("steamapps/common/Wakfu/logs")).unwrap();
        let escaped = library.to_string_lossy().replace('\\', "\\\\");
        fs::write(
            steam.join("steamapps/libraryfolders.vdf"),
            format!("\"libraryfolders\"\n{{\n\t\"1\"\n\t{{\n\t\t\"path\"\t\t\"{escaped}\"\n\t}}\n}}\n"),
        )
        .unwrap();

        let candidates = wakfu_log_candidates(&CandidateRoots {
            appdata: Some(appdata.clone()),
            local_appdata: Some(local.clone()),
            steam_roots: vec![steam],
            running_installs: vec![root.join("Games").join("Wakfu")],
            ..Default::default()
        });
        let has = |dir: PathBuf, kind: SourceKind| {
            candidates.iter().any(|c| c.dir == dir && c.kind == kind)
        };
        assert!(has(appdata.join("zaap").join("gamesLogs").join("wakfu").join("logs"), SourceKind::Ankama));
        assert!(has(appdata.join("zaapi").join("gamesLogs").join("wakfu").join("logs"), SourceKind::SteamLauncher));
        assert!(has(appdata.join("Ankama Launcher Next").join("gamesLogs").join("wakfu").join("logs"), SourceKind::Other));
        assert!(has(local.join("zaapi-beta").join("gamesLogs").join("wakfu").join("logs"), SourceKind::SteamLauncher));
        assert!(has(library.join("steamapps").join("common").join("Wakfu").join("logs"), SourceKind::SteamGame));
        // Verified Steam layout: preferences\logs inside the install folder.
        assert!(has(library.join("steamapps").join("common").join("Wakfu").join("preferences").join("logs"), SourceKind::SteamGame));
        assert!(has(root.join("Games").join("Wakfu").join("preferences").join("logs"), SourceKind::Ankama));
        assert!(has(root.join("Games").join("Wakfu").join("logs"), SourceKind::Ankama));
        // The verified Ankama folder is not listed twice by the generic scan.
        assert_eq!(
            candidates
                .iter()
                .filter(|c| c.dir.to_string_lossy().to_lowercase().contains("zaap\\gameslogs")
                    || c.dir.to_string_lossy().to_lowercase().contains("zaap/gameslogs"))
                .count(),
            1
        );
    }

    #[test]
    fn running_executable_maps_to_its_install_and_kind() {
        let steam = Path::new(r"D:\SteamLibrary\steamapps\common\Wakfu\jre\bin\javaw.exe");
        let install = wakfu_install_of(steam).unwrap();
        assert_eq!(install, Path::new(r"D:\SteamLibrary\steamapps\common\Wakfu"));
        assert_eq!(install_kind(&install), SourceKind::SteamGame);
        let ankama = Path::new(r"C:\Users\a\AppData\Local\Ankama\Wakfu\jre\bin\javaw.exe");
        assert_eq!(install_kind(&wakfu_install_of(ankama).unwrap()), SourceKind::Ankama);
        assert!(wakfu_install_of(Path::new(r"C:\Program Files\Java\bin\javaw.exe")).is_none());
        let roots = CandidateRoots {
            running_installs: vec![install],
            ..Default::default()
        };
        assert_eq!(roots.running_kinds(), [SourceKind::SteamGame]);
    }

    #[test]
    fn undocumented_layouts_are_found_inside_the_running_install_and_zaapi() {
        let root = crate::combat::source::tests::scratch("search");
        let install = root.join("steamapps/common/Wakfu");
        let nested = install.join("game/logs");
        fs::create_dir_all(&nested).unwrap();
        fs::write(nested.join("wakfu_chat.log"), "").unwrap();
        // Asset folders are skipped even if they contain a log name.
        fs::create_dir_all(install.join("contents/logs")).unwrap();
        fs::write(install.join("contents/logs/wakfu.log"), "").unwrap();
        let appdata = root.join("Roaming");
        let zaapi = appdata.join("zaapi/logs/wakfu");
        fs::create_dir_all(&zaapi).unwrap();
        fs::write(zaapi.join("wakfu.log"), "").unwrap();

        let candidates = wakfu_log_candidates(&CandidateRoots {
            appdata: Some(appdata),
            running_installs: vec![install.clone()],
            ..Default::default()
        });
        let found = |dir: &Path, kind| candidates.iter().any(|c| c.dir == dir && c.kind == kind);
        assert!(found(&nested, SourceKind::SteamGame), "{candidates:?}");
        assert!(found(&zaapi, SourceKind::SteamLauncher), "{candidates:?}");
        assert!(!candidates.iter().any(|c| c.dir.ends_with("contents/logs")));
    }

    #[test]
    fn deep_search_finds_logs_in_the_steam_folder_and_home_but_skips_heavy_folders() {
        let root = crate::combat::source::tests::scratch("deep");
        let steam = root.join("Steam");
        let home = root.join("Home");
        fs::create_dir_all(steam.join("logs")).unwrap();
        fs::write(steam.join("logs/wakfu_chat.log"), "").unwrap();
        fs::create_dir_all(home.join("Documents/Ankama/Wakfu/logs")).unwrap();
        fs::write(home.join("Documents/Ankama/Wakfu/logs/wakfu.log"), "").unwrap();
        fs::create_dir_all(home.join("AppData/Local/Temp/x")).unwrap();
        fs::write(home.join("AppData/Local/Temp/x/wakfu.log"), "").unwrap();

        let roots = CandidateRoots {
            steam_roots: vec![steam.clone()],
            home: Some(home.clone()),
            ..Default::default()
        };
        let found = deep_search(&roots);
        assert!(found.iter().any(|c| c.dir == steam.join("logs") && c.kind == SourceKind::SteamGame), "{found:?}");
        assert!(found.iter().any(|c| c.dir == home.join("Documents/Ankama/Wakfu/logs")), "{found:?}");
        assert!(!found.iter().any(|c| c.dir.ends_with("Temp/x")), "{found:?}");
        assert_eq!(found.len(), 2, "{found:?}");
        // The Steam folder's `logs` is also a fixed candidate.
        assert!(wakfu_log_candidates(&roots).iter().any(|c| c.dir == steam.join("logs")));
    }

    /// Manual check on a real PC: `cargo test deep_search_on_this_pc -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn deep_search_on_this_pc() {
        let started = std::time::Instant::now();
        let found = deep_search(&CandidateRoots::from_env());
        println!("{} ms, {} folders", started.elapsed().as_millis(), found.len());
        for candidate in found {
            println!("{:?} {}", candidate.kind, candidate.dir.display());
        }
    }

    #[test]
    fn path_patterns_hide_the_user_and_keep_the_layout() {
        let roots = CandidateRoots {
            appdata: Some(PathBuf::from(r"C:\Users\Jalato\AppData\Roaming")),
            local_appdata: Some(PathBuf::from(r"C:\Users\Jalato\AppData\Local")),
            home: Some(PathBuf::from(r"C:\Users\Jalato")),
            steam_roots: vec![PathBuf::from(r"C:\Program Files (x86)\Steam")],
            running_installs: vec![PathBuf::from(r"D:\SteamLibrary\steamapps\common\Wakfu")],
            ..Default::default()
        };
        let pattern = |p: &str| path_pattern(Path::new(p), &roots);
        assert_eq!(pattern(r"C:\Users\Jalato\AppData\Roaming\zaapi\gamesLogs\wakfu\logs"), r"%APPDATA%\zaapi\gamesLogs\wakfu\logs");
        assert_eq!(pattern(r"C:\Users\Jalato\AppData\Local\Ankama\Wakfu\logs"), r"%LOCALAPPDATA%\Ankama\Wakfu\logs");
        assert_eq!(pattern(r"C:\Program Files (x86)\Steam\logs"), r"<Steam>\logs");
        assert_eq!(pattern(r"D:\SteamLibrary\steamapps\common\Wakfu\game\logs"), r"<instalación de Wakfu>\game\logs");
        assert_eq!(pattern(r"C:\Users\Jalato\logs"), r"%USERPROFILE%\logs");
        let other = pattern(r"E:\Juegos de Jalato\Wakfu\logs");
        assert_eq!(other, r"<otra carpeta>\…\Wakfu\logs");
        assert!(!other.contains("Jalato"));
    }

    #[test]
    fn library_paths_unescape_vdf_backslashes() {
        let vdf = "\"0\"\n{\n\t\"path\"\t\t\"D:\\\\Games\\\\SteamLibrary\"\n\t\"label\"\t\t\"\"\n}";
        assert_eq!(steam_library_paths(vdf), [PathBuf::from(r"D:\Games\SteamLibrary")]);
    }

    #[test]
    fn missing_file_reports_missing_then_reads_from_its_first_line() {
        let dir = crate::combat::source::tests::scratch("late-file");
        let path = dir.join("wakfu_chat.log");
        let mut tail = LogTail::new(Some(path.clone()));
        assert_eq!(tail.state(), FileState::Missing);
        fs::write(&path, "primera\n").unwrap();
        assert_eq!(tail.poll_lines().0, ["primera"]);
        assert_eq!(tail.state(), FileState::Present);
    }
}
