//! Persistent Combat, HUD, OBS, and Icon Mode settings (`%APPDATA%/Elioscope/combat_settings.json`).

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

pub const HUD_MIN_WIDTH: u32 = 160;
pub const HUD_MAX_WIDTH: u32 = 1600;
pub const HUD_MIN_HEIGHT: u32 = 60;
pub const HUD_MAX_HEIGHT: u32 = 1200;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CombatSettings {
    pub log_directory: Option<PathBuf>,
    /// Last folder that received Wakfu lines, found without a manual choice.
    pub learned_log_directory: Option<PathBuf>,
    pub hud_enabled: bool,
    pub only_over_wakfu: bool,
    pub auto_hide_out_of_combat: bool,
    pub auto_hide_seconds: u32,
    /// "simple" | "comfortable" | "complete"
    pub hud_preset: String,
    /// "compact" (one line for Dir/Ind, icon states, one spell row) | "classic"
    /// (chips, named states, two spell rows, every fighter in the list).
    pub hud_layout: String,
    /// "turn" | "fight"
    pub counter_mode: String,
    pub show_combo: bool,
    pub show_meter: bool,
    pub show_heals: bool,
    pub show_armor: bool,
    /// Active states (with icons) of the ally in turn and the foes, in the HUD.
    pub show_states: bool,
    /// Read the enemy card on its own after a right click in a fight.
    pub auto_enemy_card: bool,
    /// Read the dungeon and stasis indicator at fight boundaries.
    pub auto_dungeon_badge: bool,
    /// Keep the HUD up outside fights with the farming session (kamas and XP per hour).
    pub farm_hud: bool,
    /// Let screen captures and streams (Discord, OBS window capture, Snipping
    /// Tool) see the HUD. On by default since 0.1.15: players sharing their
    /// screen expect viewers to see it; whoever wants it hidden turns it off.
    pub hud_in_captures: bool,
    /// Settings saved before 0.1.15 had captures off by default; they are
    /// switched on once, and from then on the player's choice stays.
    #[serde(default)]
    pub captures_default_applied: bool,
    pub only_allies: bool,
    /// Fighters listed in the HUD meter: "allies" | "enemies" | "all".
    /// `None` keeps following `only_allies` (settings saved before 0.1.7).
    pub hud_side: Option<String>,
    pub hud_opacity: f32,
    pub hud_scale: f32,
    pub hud_x: Option<i32>,
    pub hud_y: Option<i32>,
    /// Size chosen by resizing the HUD, in logical pixels. `None` fits the content.
    pub hud_width: Option<u32>,
    pub hud_height: Option<u32>,
    /// Text size multiplier, independent of icons.
    pub hud_font_scale: f32,
    /// Spell, class and fighter icon size multiplier.
    pub hud_icon_scale: f32,
    pub obs_enabled: bool,
    pub obs_port: u16,
    /// "cloud" | "local"
    pub icon_mode: String,
    /// Characters marked as female: the log doesn't say the sex, so the player
    /// picks it once and the class portrait follows.
    pub female_characters: Vec<String>,
}

impl Default for CombatSettings {
    fn default() -> Self {
        Self {
            log_directory: None,
            learned_log_directory: None,
            hud_enabled: false,
            only_over_wakfu: true,
            auto_hide_out_of_combat: true,
            auto_hide_seconds: 10,
            hud_preset: "comfortable".to_string(),
            hud_layout: "compact".to_string(),
            counter_mode: "turn".to_string(),
            show_combo: true,
            show_meter: false,
            show_heals: true,
            show_armor: true,
            show_states: true,
            auto_enemy_card: true,
            auto_dungeon_badge: true,
            farm_hud: false,
            hud_in_captures: true,
            captures_default_applied: true,
            only_allies: true,
            hud_side: None,
            hud_opacity: 0.92,
            hud_scale: 1.0,
            hud_x: None,
            hud_y: None,
            hud_width: None,
            hud_height: None,
            hud_font_scale: 1.0,
            hud_icon_scale: 1.0,
            obs_enabled: true,
            obs_port: 17420,
            icon_mode: "cloud".to_string(),
            female_characters: Vec::new(),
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
        let mut store = Self { path, settings };
        if !store.settings.captures_default_applied {
            let mut next = store.settings.clone();
            next.hud_in_captures = true;
            next.captures_default_applied = true;
            store.update(next);
        }
        store
    }

    pub fn get(&self) -> CombatSettings {
        self.settings.clone()
    }

    pub fn auto_dungeon_badge(&self) -> bool {
        self.settings.auto_dungeon_badge
    }

    pub fn update(&mut self, mut next: CombatSettings) -> CombatSettings {
        next.log_directory = self.settings.log_directory.clone();
        next.learned_log_directory = self.settings.learned_log_directory.clone();
        // Position and size come from dragging the HUD; a stale copy from the
        // main window must not undo them. They change only through their setters.
        next.hud_x = self.settings.hud_x;
        next.hud_y = self.settings.hud_y;
        next.hud_width = self.settings.hud_width;
        next.hud_height = self.settings.hud_height;
        next.female_characters = self.settings.female_characters.clone();
        self.settings = next;
        self.settings.hud_opacity = self.settings.hud_opacity.clamp(0.35, 1.0);
        self.settings.hud_scale = self.settings.hud_scale.clamp(0.75, 1.4);
        self.settings.hud_font_scale = self.settings.hud_font_scale.clamp(0.8, 1.8);
        self.settings.hud_icon_scale = self.settings.hud_icon_scale.clamp(0.8, 2.0);
        self.settings.hud_width = self.settings.hud_width.map(|w| w.clamp(HUD_MIN_WIDTH, HUD_MAX_WIDTH));
        self.settings.hud_height = self.settings.hud_height.map(|h| h.clamp(HUD_MIN_HEIGHT, HUD_MAX_HEIGHT));
        self.settings.auto_hide_seconds = self.settings.auto_hide_seconds.clamp(3, 120);
        if self.settings.icon_mode != "local" {
            self.settings.icon_mode = "cloud".to_string();
        }
        if let Some(side) = &self.settings.hud_side {
            if !matches!(side.as_str(), "allies" | "enemies" | "all") {
                self.settings.hud_side = None;
            }
        }
        if let Some(side) = self.settings.hud_side.as_deref() {
            self.settings.only_allies = side == "allies";
        }
        if self.settings.hud_layout != "classic" {
            self.settings.hud_layout = "compact".to_string();
        }
        if self.settings.counter_mode != "turn" {
            self.settings.counter_mode = "fight".to_string();
        }
        let _ = self.persist();
        self.settings.clone()
    }

    pub fn set_character_female(&mut self, name: &str, female: bool) {
        let list = &mut self.settings.female_characters;
        list.retain(|n| n != name);
        if female {
            list.push(name.to_string());
            list.sort();
        }
        let _ = self.persist();
    }

    pub fn set_log_directory(&mut self, directory: Option<PathBuf>) -> Result<(), String> {
        let previous = std::mem::replace(&mut self.settings.log_directory, directory);
        if let Err(error) = self.persist() {
            self.settings.log_directory = previous;
            return Err(format!("No se pudo guardar la ubicación del registro. {error}"));
        }
        Ok(())
    }

    /// Remembers the folder where Wakfu wrote, so the next start follows it at once.
    pub fn set_learned_log_directory(&mut self, directory: PathBuf) {
        if self.settings.learned_log_directory.as_ref() != Some(&directory) {
            self.settings.learned_log_directory = Some(directory);
            let _ = self.persist();
        }
    }

    /// Stores the size chosen by resizing, or `None` to fit the content again.
    pub fn set_hud_size(&mut self, size: Option<(u32, u32)>) {
        self.settings.hud_width = size.map(|(w, _)| w.clamp(HUD_MIN_WIDTH, HUD_MAX_WIDTH));
        self.settings.hud_height = size.map(|(_, h)| h.clamp(HUD_MIN_HEIGHT, HUD_MAX_HEIGHT));
        let _ = self.persist();
    }

    pub fn set_position(&mut self, x: i32, y: i32) {
        self.settings.hud_x = Some(x);
        self.settings.hud_y = Some(y);
        let _ = self.persist();
    }

    fn persist(&self) -> Result<(), Box<dyn std::error::Error>> {
        if let Some(dir) = self.path.parent() {
            fs::create_dir_all(dir)?;
        }
        let tmp = self.path.with_extension("json.tmp");
        fs::write(&tmp, serde_json::to_string_pretty(&self.settings)?)?;
        fs::rename(&tmp, &self.path)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn old_settings_show_the_hud_in_captures_once_and_then_keep_the_choice() {
        let dir = std::env::temp_dir().join(format!("elioscope-settings-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("combat_settings.json");
        fs::write(&path, r#"{"hudEnabled":true,"hudInCaptures":false}"#).unwrap();

        let mut store = SettingsStore::open(path.clone());
        assert!(store.get().hud_in_captures, "old files switch captures on");
        let mut next = store.get();
        next.hud_in_captures = false;
        store.update(next);

        let reopened = SettingsStore::open(path);
        assert!(!reopened.get().hud_in_captures, "the player's later choice stays");
        let _ = fs::remove_dir_all(&dir);
    }
}
