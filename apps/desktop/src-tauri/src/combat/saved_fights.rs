//! Atomic disk persistence for saved fights (`%APPDATA%/Elioscope/saved_fights.json`).
//! Adapted from TakTik (MIT, Copyright (c) 2026 Utruna).

use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64)
}

pub struct SavedFights {
    path: PathBuf,
    fights: Vec<Value>,
    next_id: u64,
    session: HashMap<u64, u64>,
}

fn saved_id(fight: &Value) -> Option<u64> {
    fight.get("savedId").and_then(Value::as_u64)
}

impl SavedFights {
    pub fn open(path: PathBuf) -> Self {
        let fights: Vec<Value> = fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str::<Value>(&text).ok())
            .and_then(|file| file.get("fights").and_then(Value::as_array).cloned())
            .unwrap_or_default()
            .into_iter()
            .filter(|fight| saved_id(fight).is_some())
            .collect();
        let next_id = fights.iter().filter_map(saved_id).max().unwrap_or(0) + 1;
        Self {
            path,
            fights,
            next_id,
            session: HashMap::new(),
        }
    }

    pub fn save(&mut self, fight: &Value) -> Result<u64, String> {
        let id = fight
            .get("id")
            .and_then(Value::as_u64)
            .ok_or("Combate no encontrado.")?;
        if fight.get("live") == Some(&Value::Bool(true)) {
            return Err("Espera a que termine el combate para guardarlo.".into());
        }
        if let Some(&existing) = self.session.get(&id) {
            return Ok(existing);
        }
        let assigned = self.next_id;
        let mut kept = fight.clone();
        kept["savedId"] = json!(assigned);
        kept["savedAt"] = json!(now_ms());
        kept["isNew"] = json!(false);
        kept["saved"] = json!(true);
        self.fights.push(kept);
        self.session.insert(id, assigned);
        self.next_id += 1;
        self.persist()?;
        Ok(assigned)
    }

    pub fn delete(&mut self, saved: u64) -> bool {
        let before = self.fights.len();
        self.fights.retain(|fight| saved_id(fight) != Some(saved));
        self.session.retain(|_, s| *s != saved);
        let deleted = self.fights.len() != before;
        if deleted {
            let _ = self.persist();
        }
        deleted
    }

    pub fn saved_id_of(&self, session_id: u64) -> Option<u64> {
        self.session.get(&session_id).copied()
    }

    pub fn merge_into(&self, recap: &mut Value) {
        let Some(fights) = recap.get_mut("fights").and_then(Value::as_array_mut) else {
            return;
        };
        let mut in_session = Vec::new();
        for fight in fights.iter_mut() {
            let saved = fight
                .get("id")
                .and_then(Value::as_u64)
                .and_then(|id| self.saved_id_of(id));
            fight["saved"] = json!(saved.is_some());
            fight["savedId"] = json!(saved);
            in_session.extend(saved);
        }
        for kept in self.fights.iter().rev() {
            let Some(saved) = saved_id(kept) else {
                continue;
            };
            if in_session.contains(&saved) {
                continue;
            }
            let mut fight = kept.clone();
            fight["id"] = json!(format!("saved-{saved}"));
            fight["saved"] = json!(true);
            fight["live"] = json!(false);
            fight["isNew"] = json!(false);
            fights.push(fight);
        }
    }

    fn persist(&self) -> Result<(), String> {
        let result = (|| -> std::io::Result<()> {
            if let Some(dir) = self.path.parent() {
                fs::create_dir_all(dir)?;
            }
            let tmp = self.path.with_extension("json.tmp");
            let body = serde_json::to_string(&json!({ "fights": self.fights }))
                .map_err(std::io::Error::other)?;
            fs::write(&tmp, body)?;
            fs::rename(&tmp, &self.path)
        })();
        result.map_err(|_| "No se pudo guardar el combate en el disco.".to_string())
    }
}
