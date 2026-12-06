//! Real-time `wakfu.log` reader with mid-fight startup recovery.
//!
//! On startup, reads the tail (up to 4 MB) of `wakfu.log` starting at a complete line
//! boundary so that launching Elioscope in the middle of a fight recovers the entire
//! fight from Turn 1 (plus recent fights from the same Wakfu session), and then polls
//! appended bytes every 250 ms.

use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

const BOOTSTRAP_TAIL_BYTES: u64 = 4 * 1024 * 1024;
const READ_CHUNK_BYTES: usize = 256 * 1024;
const HEAD_BYTES: usize = 64;

pub struct LogTail {
    path: PathBuf,
    offset: u64,
    head: Vec<u8>,
    carry: Vec<u8>,
    initialized: bool,
}

impl LogTail {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            offset: 0,
            head: Vec::new(),
            carry: Vec::new(),
            initialized: false,
        }
    }

    pub fn exists(&self) -> bool {
        self.path.is_file()
    }

    /// Reads newly appended complete UTF-8 lines.
    /// Returns `(lines, rotated_or_restarted)`.
    pub fn poll_lines(&mut self) -> (Vec<String>, bool) {
        let Ok(meta) = fs::metadata(&self.path) else {
            return (Vec::new(), false);
        };
        let len = meta.len();
        let Ok(mut file) = File::open(&self.path) else {
            return (Vec::new(), false);
        };

        let mut rotated = false;
        let current_head = read_head(&mut file, len);

        if !self.initialized {
            self.initialized = true;
            self.head = current_head;
            if len > BOOTSTRAP_TAIL_BYTES {
                self.offset = len - BOOTSTRAP_TAIL_BYTES;
            } else {
                self.offset = 0;
            }
            // If we jumped into the middle of a huge log, discard the first partial line.
            let drop_first_partial = self.offset > 0;
            let lines = self.read_from_offset(&mut file, len, drop_first_partial);
            return (lines, false);
        }

        if len < self.offset || (!self.head.is_empty() && !current_head.is_empty() && current_head != self.head) {
            self.offset = 0;
            self.carry.clear();
            self.head = current_head;
            rotated = true;
        }

        if len <= self.offset {
            return (Vec::new(), rotated);
        }

        let lines = self.read_from_offset(&mut file, len, false);
        (lines, rotated)
    }

    fn read_from_offset(
        &mut self,
        file: &mut File,
        len: u64,
        drop_first_partial: bool,
    ) -> Vec<String> {
        if file.seek(SeekFrom::Start(self.offset)).is_err() {
            return Vec::new();
        }
        let mut out = Vec::new();
        let mut skipped_partial = !drop_first_partial;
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
                if !skipped_partial {
                    skipped_partial = true;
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
        if let Ok(meta) = fs::metadata(&self.path) {
            self.offset = meta.len();
            self.carry.clear();
            if let Ok(mut file) = File::open(&self.path) {
                self.head = read_head(&mut file, meta.len());
            }
            self.initialized = true;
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

pub fn default_wakfu_log_path() -> PathBuf {
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("zaap")
        .join("gamesLogs")
        .join("wakfu")
        .join("logs")
        .join("wakfu.log")
}

pub fn elioscope_data_dir() -> PathBuf {
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("Elioscope")
}

#[allow(dead_code)]
pub fn is_same_path(a: &Path, b: &Path) -> bool {
    a == b
}
