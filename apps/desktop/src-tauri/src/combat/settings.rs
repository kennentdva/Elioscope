//! Persistent Combat, HUD, OBS, and Icon Mode settings (`%APPDATA%/Elioscope/combat_settings.json`).

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CombatSettings {
    pub hud_enabled: bool,
    pub only_over_wakfu: bool,
    pub auto_hide_out_of_combat: bool,
    pub auto_hide_seconds: u32,
    /// "simple" | "comfortable" | "complete"
    pub hud_preset: String,
    /// "turn" | "fight"
    pub counter_mode: String,
    pub show_combo: bool,
    pub show_meter: bool,
    pub show_heals: bool,
    pub show_armor: bool,
    pub only_allies: bool,
    pub hud_opacity: f32,
    pub hud_scale: f32,
    pub hud_x: Option<i32>,
    pub hud_y: Option<i32>,
    pub obs_enabled: bool,
    pub obs_port: u16,
    /// "cloud" | "local"
    pub icon_mode: String,
}

impl Default for CombatSettings {
    fn default() -> Self {
        Self {
            hud_enabled: false,
            only_over_wakfu: true,
            auto_hide_out_of_combat: true,
            auto_hide_seconds: 10,
            hud_preset: "comfortable".to_string(),
            counter_mode: "turn".to_string(),
            show_combo: true,
            show_meter: false,
            show_heals: true,
            show_armor: true,
            only_allies: true,
            hud_opacity: 0.92,
            hud_scale: 1.0,
            hud_x: None,
            hud_y: None,
            obs_enabled: true,
            obs_port: 17420,
            icon_mode: "cloud".to_string(),
        }
    }
}

impl CombatSettings {
    pub fn apply_preset(&mut self, preset: &str) {
        match preset {
            "simple" => {
                self.hud_preset = "simple".to_string();
                self.show_combo = true;
                self.show_meter = false;
                self.show_heals = false;
                self.show_armor = false;
            }
            "complete" => {
                self.hud_preset = "complete".to_string();
                self.show_combo = true;
                self.show_meter = true;
                self.show_heals = true;
                self.show_armor = true;
            }
            _ => {
                self.hud_preset = "comfortable".to_string();
                self.show_combo = true;
                self.show_meter = false;
                self.show_heals = true;
                self.show_armor = true;
            }
        }
    }
}

pub struct SettingsStore {
    path: PathBuf,
    settings: CombatSettings,
}

impl SettingsStore {
    pub fn open(path: PathBuf) -> Self {
        let settings = fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str::<CombatSettings>(&s).ok())
            .unwrap_or_default();
        Self { path, settings }
    }

    pub fn get(&self) -> CombatSettings {
        self.settings.clone()
    }

    pub fn update(&mut self, next: CombatSettings) -> CombatSettings {
        self.settings = next;
        self.settings.hud_opacity = self.settings.hud_opacity.clamp(0.35, 1.0);
        self.settings.hud_scale = self.settings.hud_scale.clamp(0.75, 1.4);
        self.settings.auto_hide_seconds = self.settings.auto_hide_seconds.clamp(3, 120);
        if self.settings.icon_mode != "local" {
            self.settings.icon_mode = "cloud".to_string();
        }
        if self.settings.counter_mode != "turn" {
            self.settings.counter_mode = "fight".to_string();
        }
        self.persist();
        self.settings.clone()
    }

    pub fn set_position(&mut self, x: i32, y: i32) {
        self.settings.hud_x = Some(x);
        self.settings.hud_y = Some(y);
        self.persist();
    }

    fn persist(&self) {
        if let Some(dir) = self.path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let tmp = self.path.with_extension("json.tmp");
        if let Ok(text) = serde_json::to_string_pretty(&self.settings) {
            if fs::write(&tmp, text).is_ok() {
                let _ = fs::rename(&tmp, &self.path);
            }
        }
    }
}
