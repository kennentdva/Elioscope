//! Reads complete lines appended to the local Wakfu logs after Elioscope starts.

use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

const READ_CHUNK_BYTES: usize = 256 * 1024;
const HEAD_BYTES: usize = 64;

pub struct LogTail {
    path: Option<PathBuf>,
    offset: u64,
    head: Vec<u8>,
    carry: Vec<u8>,
    skip_partial: bool,
}

impl LogTail {
    pub fn new(path: Option<PathBuf>) -> Self {
        let mut tail = Self {
            path,
            offset: 0,
            head: Vec::new(),
            carry: Vec::new(),
            skip_partial: false,
        };
        tail.seek_to_end();
        tail
    }

    pub fn exists(&self) -> bool {
        self.path.as_ref().is_some_and(|path| path.is_file())
    }

    /// Reads newly appended complete UTF-8 lines.
    /// Returns `(lines, rotated_or_restarted)`.
    pub fn poll_lines(&mut self) -> (Vec<String>, bool) {
        let Some(path) = &self.path else {
            return (Vec::new(), false);
        };
        let Ok(meta) = fs::metadata(path) else {
            return (Vec::new(), false);
        };
        let len = meta.len();
        let Ok(mut file) = File::open(path) else {
            return (Vec::new(), false);
        };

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
            return Vec::new();
        }
        let mut out = Vec::new();
        let mut buf = vec![0u8; READ_CHUNK_BYTES];
        let mut remaining = len.saturating_sub(self.offset);

        while remaining > 0 {
            let want = (remaining as usize).min(buf.len());
            let Ok(n) = file.read(&mut buf[..want]) else {
                break;
            };
            if n == 0 {
                break;
            }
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

pub fn default_wakfu_logs_dir() -> Option<PathBuf> {
    let root = PathBuf::from(std::env::var_os("APPDATA")?);
    let candidates = [
        root.join("zaap/gamesLogs/wakfu/logs"),
        root.join("zaapi/gamesLogs/wakfu/logs"),
        root.join("zaapi"),
        root.join("zaap2/repositories/production/wakfu/windows/main/logs/logs"),
    ];
    candidates
        .iter()
        .filter_map(|path| {
            ["wakfu_chat.log", "wakfu.log"]
                .iter()
                .filter_map(|name| fs::metadata(path.join(name)).ok())
                .filter(|meta| meta.is_file())
                .map(|meta| meta.modified().unwrap_or(std::time::UNIX_EPOCH))
                .max()
                .map(|mtime| (mtime, path))
        })
        .max_by_key(|(mtime, _)| *mtime)
        .map(|(_, path)| path.clone())
        .or_else(|| candidates.into_iter().next())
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
                ["wakfu.log", "wakfu_chat.log"]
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
