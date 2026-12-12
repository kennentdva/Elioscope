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
    /// Subtle animations in the live HUD (count-up numbers, crit flash, cast pop, combo pulse).
    pub hud_animations: bool,
    /// Read the enemy card on its own after a right click in a fight.
    pub auto_enemy_card: bool,
    /// Read the dungeon and stasis indicator at fight boundaries.
    pub auto_dungeon_badge: bool,
    /// Read the fight's challenge from the screen when a fight starts and show it big in the HUD.
    pub challenge_banner: bool,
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
    /// Spell order planned for one turn of each character, shown in the HUD with the next one
    /// lit. Spell names as the log writes them, so casts can be matched.
    pub combos: Vec<ComboPlan>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ComboPlan {
    /// The character's name in the game (as the log writes it).
    pub fighter: String,
    /// The player's name for it («Un enemigo», «Grupo»…); empty for the main one of old files.
    pub name: String,
    pub steps: Vec<String>,
    /// Icon address of each step (empty when unknown): the HUD hasn't seen spells not cast yet.
    pub icons: Vec<String>,
}

/// Only web or local icon addresses reach the HUD's `<img>`.
fn clean_icon(icon: &str) -> String {
    let icon = icon.trim();
    let allowed = icon.len() <= 400
        && (icon.starts_with("https://") || icon.starts_with("http://127.0.0.1:"))
        && !icon.contains(['"', '\'', '<', '>', ' ']);
    if allowed { icon.to_string() } else { String::new() }
}

/// Longest combo kept: more than a turn's worth of spells is a mistake, not a plan.
pub const COMBO_MAX_STEPS: usize = 12;
/// Combos per character: enough for one target, a group and a boss; more is noise in the HUD.
pub const COMBO_MAX_PER_FIGHTER: usize = 4;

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
            hud_animations: true,
            auto_enemy_card: true,
            auto_dungeon_badge: true,
            challenge_banner: true,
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
            combos: Vec::new(),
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

    pub fn challenge_banner(&self) -> bool {
        self.settings.challenge_banner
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
        next.combos = self.settings.combos.clone();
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

    /// Replaces one of a character's combos (by name); no steps removes it. A new one past the
    /// limit is refused, so `false` tells the player why nothing changed.
    pub fn set_combo(&mut self, fighter: &str, name: &str, steps: &[String], icons: &[String]) -> bool {
        let fighter = fighter.trim();
        let name: String = name.trim().chars().take(30).collect();
        let (steps, icons): (Vec<String>, Vec<String>) = steps
            .iter()
            .enumerate()
            .map(|(i, step)| (step.trim().chars().take(60).collect::<String>(), clean_icon(icons.get(i).map_or("", String::as_str))))
            .filter(|(step, _)| !step.is_empty())
            .take(COMBO_MAX_STEPS)
            .unzip();
        let list = &mut self.settings.combos;
        let at = list.iter().position(|combo| combo.fighter == fighter && combo.name == name);
        match (at, fighter.is_empty() || steps.is_empty()) {
            (Some(at), true) => {
                list.remove(at);
            }
            (Some(at), false) => {
                list[at].steps = steps;
                list[at].icons = icons;
            }
            (None, true) => return true,
            (None, false) => {
                if list.iter().filter(|combo| combo.fighter == fighter).count() >= COMBO_MAX_PER_FIGHTER {
                    return false;
                }
                // Kept in creation order: the first one is what the HUD shows before any cast.
                list.push(ComboPlan { fighter: fighter.chars().take(40).collect(), name, steps, icons });
            }
        }
        let _ = self.persist();
        true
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

    #[test]
    fn combos_are_kept_by_their_own_setter_and_survive_a_settings_update() {
        let dir = std::env::temp_dir().join(format!("elioscope-combos-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("combat_settings.json");
        let mut store = SettingsStore::open(path.clone());
        let steps: Vec<String> = ["Flecha  ", "", "Lluvia"].iter().map(|s| s.to_string()).chain((0..20).map(|i| format!("H{i}"))).collect();
        let icons = vec!["https://cdn.example/a.png".to_string(), "x".into(), "javascript:alert(1)".into()];
        assert!(store.set_combo(" Pruebo ", "", &steps, &icons));
        let combo = &store.get().combos[0];
        assert_eq!(combo.icons[0], "https://cdn.example/a.png");
        assert_eq!(combo.icons[1], "", "the empty step's icon goes with it; only web icons stay");
        assert_eq!(combo.fighter, "Pruebo");
        assert_eq!(combo.steps.len(), COMBO_MAX_STEPS, "capped");
        assert_eq!(&combo.steps[..2], ["Flecha", "Lluvia"], "trimmed, empty dropped");

        let mut stale = store.get();
        stale.combos.clear();
        store.update(stale);
        assert_eq!(store.get().combos.len(), 1, "a stale copy from the main window doesn't erase it");
        assert_eq!(SettingsStore::open(path).get().combos.len(), 1, "saved");

        let one = vec!["Flecha".to_string()];
        for name in ["Grupo", "Jefe", "Uno"] {
            assert!(store.set_combo("Pruebo", name, &one, &[]));
        }
        assert!(!store.set_combo("Pruebo", "Quinto", &one, &[]), "four per character at most");
        assert!(store.set_combo("Otro", "Quinto", &one, &[]), "the limit is per character");
        assert!(store.set_combo("Pruebo", "Jefe", &["Lluvia".to_string()], &[]), "editing one at the limit works");
        let names: Vec<_> = store.get().combos.iter().filter(|c| c.fighter == "Pruebo").map(|c| c.name.clone()).collect();
        assert_eq!(names, ["", "Grupo", "Jefe", "Uno"], "creation order kept");

        store.set_combo("Pruebo", "", &[], &[]);
        assert_eq!(store.get().combos.iter().filter(|c| c.fighter == "Pruebo").count(), 3, "no steps removes only that one");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn hud_animations_default_on_for_legacy_files_and_persist_off() {
        let dir = std::env::temp_dir().join(format!("elioscope-anim-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("combat_settings.json");
        fs::write(&path, r#"{"hudEnabled":true}"#).unwrap();

        let mut store = SettingsStore::open(path.clone());
        assert!(store.get().hud_animations, "legacy settings enable HUD animations by default");

        let mut next = store.get();
        next.hud_animations = false;
        store.update(next);

        let reopened = SettingsStore::open(path);
        assert!(!reopened.get().hud_animations, "turning animations off persists");
        let _ = fs::remove_dir_all(&dir);
    }
}
