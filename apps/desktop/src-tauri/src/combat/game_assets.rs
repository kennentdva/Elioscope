//! Pictures read from the local Wakfu install, never bundled with Elioscope.
//!
//! - **Monster pictures.** `contents/animations/npcs/npcs.jar` lists one animation per
//!   monster look, named `<family><monster id, 5 digits>.anm`. The monster id is the
//!   `breed` number in the `[_FL_]` log lines, so the file names map a monster to the
//!   picture id that Ankama's site uses (`static.ankama.com/.../monster/42/<id>.png`).
//! - **Class portraits.** `contents/gui_jar/gui.jar` holds the round faces of the class
//!   selection screen in `breeds/illustrations/circle/<breed × 10 + sex>.tga`. The log
//!   does not say the sex: the player marks each character once (male by default). They are turned
//!   into PNG and kept in the icon cache.
//!
//! - **State icons.** `gui.jar` also has `icons/states/<state id>.tga`, and the texts
//!   in `contents/i18n/i18n_<lang>.jar` name each state (`content.8.<state id>=Name`).
//!   Together they turn a state name from the log into its icon. Not every state has
//!   a file under its own id (the rest are only linked in the binary data).
//!
//! - **Job icons.** The coloured job pictures of the game's Oficios list sit stacked in one
//!   atlas, `theme/images/pictos/Craft-Icons-Big.tga`, in a fixed order (`JOB_ATLAS_ORDER`).
//!   Each one is cut out by its transparent gaps and cached as PNG.
//!
//! Only the zip directory and single entries are read; the game files are never changed.

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

pub const ANKAMA_MONSTER_CDN: &str = "https://static.ankama.com/wakfu/portal/game/monster/42";

#[derive(Default)]
pub struct GameAssets {
    pub install: Option<PathBuf>,
    gui_jar: Option<PathBuf>,
    monster_pictures: HashMap<u32, u64>,
    /// Normalized state name (any game language) → state id that has an icon.
    state_icons: HashMap<String, u32>,
    /// Normalized state name → what the game says it does (`state_descriptions`).
    state_descriptions: HashMap<String, String>,
}

impl GameAssets {
    /// Reads the monster list of the first install that has the game files.
    pub fn load(installs: &[PathBuf]) -> Self {
        for install in installs {
            let contents = install.join("contents");
            let npcs = contents.join("animations").join("npcs").join("npcs.jar");
            let gui = contents.join("gui_jar").join("gui.jar");
            let Ok(names) = zip_entries(&npcs).map(|e| e.into_iter().map(|e| e.name)) else {
                continue;
            };
            // The log names states in the game's language: every language's texts, read once.
            let texts: Vec<String> = ["es", "fr", "en", "pt"].iter().filter_map(|lang| game_texts(&contents, lang)).collect();
            let state_icons = if gui.is_file() { load_state_icons(&gui, &texts) } else { HashMap::new() };
            let mut descriptions = HashMap::new();
            for text in &texts {
                for (name, description) in state_descriptions(text) {
                    descriptions.entry(name).or_insert(description);
                }
            }
            return Self {
                install: Some(install.clone()),
                gui_jar: gui.is_file().then_some(gui),
                monster_pictures: monster_picture_ids(names),
                state_icons,
                state_descriptions: descriptions,
            };
        }
        Self::default()
    }

    pub fn is_loaded(&self) -> bool {
        self.install.is_some()
    }

    #[cfg(test)]
    pub fn monster_count(&self) -> usize {
        self.monster_pictures.len()
    }

    pub fn monster_icon_url(&self, monster_id: u32) -> Option<String> {
        let picture = self.monster_pictures.get(&monster_id)?;
        Some(format!("{ANKAMA_MONSTER_CDN}/{picture}.png"))
    }

    pub fn has_portraits(&self) -> bool {
        self.gui_jar.is_some()
    }

    /// State id with an icon for a state name from the log, in any game language.
    pub fn state_icon_id(&self, name: &str) -> Option<u32> {
        self.state_icons.get(&normalize_state(name)).copied()
    }

    /// What a state from the log does, in the game's own words.
    pub fn state_description(&self, name: &str) -> Option<&str> {
        self.state_descriptions.get(&normalize_state(name)).map(String::as_str)
    }

    /// PNG of a state icon, from the cache or extracted from the game.
    pub fn state_png(&self, state_id: u32, cache_dir: &Path) -> Option<Vec<u8>> {
        let cached = cache_dir.join("states").join(format!("{state_id}.png"));
        if let Ok(bytes) = fs::read(&cached) {
            return Some(bytes);
        }
        let jar = self.gui_jar.as_ref()?;
        let name = format!("icons/states/{state_id}.tga");
        let entries = zip_entries(jar).ok()?;
        let entry = entries.iter().find(|e| e.name == name)?;
        let png = tga_to_png(&read_entry(jar, entry).ok()?)?;
        if let Some(dir) = cached.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(&cached, &png);
        Some(png)
    }

    /// PNG of a socket icon (`shard_file`), from the cache or extracted from the game.
    pub fn shard_png(&self, code: u32, cache_dir: &Path) -> Option<Vec<u8>> {
        let file = shard_file(code)?;
        let cached = cache_dir.join("shards").join(format!("{code}.png"));
        if let Ok(bytes) = fs::read(&cached) {
            return Some(bytes);
        }
        let jar = self.gui_jar.as_ref()?;
        let entries = zip_entries(jar).ok()?;
        let entry = entries.iter().find(|e| e.name == file)?;
        let png = tga_to_png(&read_entry(jar, entry).ok()?)?;
        if let Some(dir) = cached.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(&cached, &png);
        Some(png)
    }

    /// PNG of the class portrait, from the cache or extracted from the game.
    /// `sex`: 0 male, 1 female; the other one is used if that face is missing.
    pub fn portrait_png(&self, breed_id: u32, sex: u32, cache_dir: &Path) -> Option<Vec<u8>> {
        let code = breed_id * 10 + sex;
        let cached = cache_dir.join("portraits-v2").join(format!("{code}.png"));
        if let Ok(bytes) = fs::read(&cached) {
            return Some(bytes);
        }
        let jar = self.gui_jar.as_ref()?;
        let entries = zip_entries(jar).ok()?;
        let tga = [sex, 1 - sex].iter().find_map(|sex| {
            let name = format!("breeds/illustrations/circle/{}.tga", breed_id * 10 + sex);
            let entry = entries.iter().find(|e| e.name == name)?;
            read_entry(jar, entry).ok()
        })?;
        let png = tga_to_png(&tga)?;
        if let Some(dir) = cached.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(&cached, &png);
        Some(png)
    }
}

/// Jobs in the atlas, top to bottom, as checked against the game's Oficios window:
/// Herbolario, Pescador, Leñador, Campesino, Minero, Peletero, Joyero, Sastre,
/// Maestro de armas, Marroquinero, Armero, Cocinero, Ebanista, Panadero.
const JOB_ATLAS_ORDER: [u32; 14] = [72, 75, 71, 64, 73, 74, 78, 79, 83, 80, 77, 76, 81, 40];
const JOB_ATLAS: &str = "theme/images/pictos/Craft-Icons-Big.tga";

impl GameAssets {
    /// PNG of a job's list icon, from the cache or cut out of the game's atlas.
    pub fn job_png(&self, job_id: u32, cache_dir: &Path) -> Option<Vec<u8>> {
        let index = JOB_ATLAS_ORDER.iter().position(|&id| id == job_id)?;
        let cached = cache_dir.join("jobs").join(format!("{job_id}.png"));
        if let Ok(bytes) = fs::read(&cached) {
            return Some(bytes);
        }
        let jar = self.gui_jar.as_ref()?;
        let entries = zip_entries(jar).ok()?;
        let entry = entries.iter().find(|e| e.name == JOB_ATLAS)?;
        let (width, height, rgba) = tga_rgba(&read_entry(jar, entry).ok()?)?;
        let png = atlas_cell(width, height, &rgba, index, JOB_ATLAS_ORDER.len())?;
        if let Some(dir) = cached.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(&cached, &png);
        Some(png)
    }
}

/// The game's socket icons in `gui.jar` (`theme/images/shard<Colour><State>.tga`).
/// `code` = colour × 10 + state: colour 1 red (square), 2 green (pentagon), 3 blue (triangle),
/// 4 any colour (gold circle, «White» in the game files), 5 multicolour; state 0 empty, 1 full,
/// 2 half (multicolour only). Same colour numbers as the web's sockets.
fn shard_file(code: u32) -> Option<String> {
    let colour = match code / 10 {
        1 => "Red",
        2 => "Green",
        3 => "Blue",
        4 => "White",
        5 => "Multi",
        _ => return None,
    };
    let state = match (code % 10, code / 10) {
        (0, _) => "Empty",
        (1, _) => "Full",
        (2, 5) => "Half",
        _ => return None,
    };
    Some(format!("theme/images/shard{colour}{state}.tga"))
}

/// Cuts icon `index` out of a vertical atlas: icons are the runs of rows with visible pixels.
/// If the atlas does not have exactly `count` icons (the game changed it), nothing is returned
/// rather than a wrong picture.
fn atlas_cell(width: usize, height: usize, rgba: &[u8], index: usize, count: usize) -> Option<Vec<u8>> {
    let visible = |y: usize| (0..width).any(|x| rgba[(y * width + x) * 4 + 3] > 10);
    let mut runs = Vec::new();
    let mut start = None;
    for y in 0..=height {
        match (y < height && visible(y), start) {
            (true, None) => start = Some(y),
            (false, Some(from)) => {
                runs.push((from, y));
                start = None;
            }
            _ => {}
        }
    }
    if runs.len() != count {
        return None;
    }
    let (top, bottom) = runs[index];
    // A square cell with the icon centred, so every job icon has the same size.
    let side = width.max(bottom - top);
    let (dx, dy) = ((side - width) / 2, (side - (bottom - top)) / 2);
    let mut cell = vec![0u8; side * side * 4];
    for y in top..bottom {
        let src = y * width * 4;
        let dst = ((y - top + dy) * side + dx) * 4;
        cell[dst..dst + width * 4].copy_from_slice(&rgba[src..src + width * 4]);
    }
    rgba_png(side, side, &cell)
}

fn normalize_state(name: &str) -> String {
    name.trim().to_lowercase()
}

/// Java `.properties` text with `\uXXXX` escapes. Current game files are UTF-8; older ones were
/// Latin-1, read as such when the bytes aren't valid UTF-8.
fn decode_properties(bytes: &[u8]) -> String {
    let latin: String = match std::str::from_utf8(bytes) {
        Ok(text) => text.to_string(),
        Err(_) => bytes.iter().map(|&b| b as char).collect(),
    };
    if !latin.contains("\\u") {
        return latin;
    }
    let mut out = String::with_capacity(latin.len());
    let mut chars = latin.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\\' && chars.peek() == Some(&'u') {
            let hex: String = chars.clone().skip(1).take(4).collect();
            if let Some(decoded) = u32::from_str_radix(&hex, 16).ok().and_then(char::from_u32) {
                out.push(decoded);
                for _ in 0..5 {
                    chars.next();
                }
                continue;
            }
        }
        out.push(c);
    }
    out
}

/// State names of every installed language whose id has an icon in `gui.jar`.
/// The game's texts in one language (`contents/i18n/i18n_<lang>.jar`), decoded.
fn game_texts(contents: &Path, lang: &str) -> Option<String> {
    let jar = contents.join("i18n").join(format!("i18n_{lang}.jar"));
    let entries = zip_entries(&jar).ok()?;
    let file = format!("texts_{lang}.properties");
    let entry = entries.iter().find(|e| e.name == file)?;
    read_entry(&jar, entry).ok().map(|bytes| decode_properties(&bytes))
}

/// Guía › Misiones gets its quests from the Wakfu Wiki in English; the player's install has the
/// game's own texts in the app's language. Each map goes English name (lowercase) → name in `lang`,
/// matched by text type and id. Read at use, never copied into Elioscope.
#[derive(Default, serde::Serialize)]
pub struct QuestTexts {
    /// `content.62.<quest id>`.
    pub quests: HashMap<String, String>,
    /// `content.63.<quest id>` cleaned of game markup, keyed by lowercase English quest name.
    pub descriptions: HashMap<String, String>,
    /// Rewards: items (15) first, then creatures (7, pets) and titles (34).
    pub rewards: HashMap<String, String>,
    /// Emotes (80), as in «Emote Bow».
    pub emotes: HashMap<String, String>,
}

pub fn quest_texts(install: &Path, lang: &str) -> QuestTexts {
    let contents = install.join("contents");
    let (Some(en), Some(target)) = (game_texts(&contents, "en"), game_texts(&contents, lang)) else {
        return QuestTexts::default();
    };
    let mut rewards = name_map(&en, &target, 15);
    for kind in [7, 34] {
        for (name, local) in name_map(&en, &target, kind) {
            rewards.entry(name).or_insert(local);
        }
    }
    QuestTexts {
        quests: name_map(&en, &target, 62),
        descriptions: quest_description_map(&en, &target),
        rewards,
        emotes: name_map(&en, &target, 80),
    }
}

/// Maps English quest name (lowercase) → cleaned target-language description (`content.63.<id>`).
fn quest_description_map(en: &str, target: &str) -> HashMap<String, String> {
    let descs: HashMap<&str, String> = target
        .lines()
        .filter_map(|line| line.strip_prefix("content.63.")?.split_once('='))
        .filter_map(|(id, raw)| Some((id, clean_i18n_text(raw)?)))
        .collect();
    let mut map: HashMap<String, (u64, String)> = HashMap::new();
    for line in en.lines() {
        let Some((id, name)) = line.strip_prefix("content.62.").and_then(|r| r.split_once('=')) else { continue };
        let name = name.trim().replace('\\', "");
        if name.is_empty() || name.contains("{[") { continue; }
        let Some(desc) = descs.get(id) else { continue };
        let num_id = id.parse().unwrap_or(u64::MAX);
        map.entry(name.to_lowercase())
            .and_modify(|kept| if num_id < kept.0 { *kept = (num_id, desc.clone()); })
            .or_insert((num_id, desc.clone()));
    }
    map.into_iter().map(|(k, (_, v))| (k, v)).collect()
}

/// Strips Wakfu markup tags (`<...>`) and skips lines with runtime placeholders (`[#1]`, `{[...]}`).
fn clean_i18n_text(raw: &str) -> Option<String> {
    let mut out = String::with_capacity(raw.len());
    let mut in_tag = false;
    for c in raw.replace("\\n", " ").chars() {
        match c {
            '<' => in_tag = true,
            '>' if in_tag => in_tag = false,
            _ if !in_tag => out.push(c),
            _ => {}
        }
    }
    let out = out.split_whitespace().collect::<Vec<_>>().join(" ");
    (!out.is_empty() && !out.contains("[#") && !out.contains("{[") && !out.contains('[')).then_some(out)
}

#[derive(Clone, Debug, serde::Serialize)]
pub struct GameTranslation {
    pub kind: String,
    pub es: String,
    pub en: String,
    pub fr: String,
    pub description: Option<String>,
}

struct TranslationRow {
    kind: &'static str,
    es: String,
    en: String,
    fr: String,
    es_norm: String,
    en_norm: String,
    fr_norm: String,
    description: Option<String>,
}

static TRANSLATION_CACHE: std::sync::OnceLock<std::sync::Mutex<Option<(PathBuf, Vec<TranslationRow>)>>> =
    std::sync::OnceLock::new();

/// Searches the player's installed `i18n_{es,en,fr}.jar` files for items, spells, states,
/// monsters, quests and zones across Spanish, English and French. Read at use, never bundled.
pub fn search_game_translations(install: &Path, query: &str, limit: usize) -> Vec<GameTranslation> {
    let q = normalize_state(query);
    if q.len() < 2 || limit == 0 {
        return Vec::new();
    }
    let cache = TRANSLATION_CACHE.get_or_init(|| std::sync::Mutex::new(None));
    let mut guard = cache.lock().unwrap_or_else(|e| e.into_inner());
    let needs_load = guard.as_ref().map_or(true, |(path, _)| path != install);
    if needs_load {
        let contents = install.join("contents");
        let es = game_texts(&contents, "es").unwrap_or_default();
        let en = game_texts(&contents, "en").unwrap_or_default();
        let fr = game_texts(&contents, "fr").unwrap_or_default();
        let rows = build_translation_index(&es, &en, &fr);
        *guard = Some((install.to_path_buf(), rows));
    }
    let rows = &guard.as_ref().expect("cache populated").1;
    search_translation_rows(rows, &q, limit.min(40))
}

fn build_translation_index(es: &str, en: &str, fr: &str) -> Vec<TranslationRow> {
    // (name kind, optional Spanish description kind, label)
    const SPECS: &[(u32, Option<u32>, &str)] = &[
        (15, Some(16), "Objeto"),
        (3, Some(4), "Hechizo"),
        (8, Some(9), "Estado"),
        (7, None, "Monstruo"),
        (62, Some(63), "Misión"),
        (77, None, "Zona"),
    ];
    let parse_kind = |text: &str, kind: u32| -> HashMap<String, String> {
        let prefix = format!("content.{kind}.");
        text.lines()
            .filter_map(|line| line.strip_prefix(prefix.as_str())?.split_once('='))
            .map(|(id, name)| (id.to_string(), name.trim().replace('\\', "")))
            .filter(|(_, name)| !name.is_empty() && !name.contains("{["))
            .collect()
    };
    let mut rows = Vec::new();
    let mut seen = std::collections::HashSet::<(&'static str, String, String)>::new();
    for &(kind, desc_kind, label) in SPECS {
        let es_map = parse_kind(es, kind);
        if es_map.is_empty() { continue; }
        let en_map = parse_kind(en, kind);
        let fr_map = parse_kind(fr, kind);
        let desc_map: HashMap<String, String> = desc_kind.map_or_else(HashMap::new, |dk| {
            let prefix = format!("content.{dk}.");
            es.lines()
                .filter_map(|line| line.strip_prefix(prefix.as_str())?.split_once('='))
                .filter_map(|(id, raw)| Some((id.to_string(), clean_i18n_text(raw)?)))
                .collect()
        });
        for (id, es_name) in es_map {
            let en_name = en_map.get(&id).cloned().unwrap_or_default();
            let fr_name = fr_map.get(&id).cloned().unwrap_or_default();
            if en_name.is_empty() && fr_name.is_empty() { continue; }
            let es_norm = normalize_state(&es_name);
            let en_norm = normalize_state(&en_name);
            let fr_norm = normalize_state(&fr_name);
            if !seen.insert((label, es_norm.clone(), en_norm.clone())) { continue; }
            rows.push(TranslationRow {
                kind: label,
                es: es_name,
                en: en_name,
                fr: fr_name,
                es_norm,
                en_norm,
                fr_norm,
                description: desc_map.get(&id).cloned(),
            });
        }
    }
    rows
}

fn search_translation_rows(rows: &[TranslationRow], q: &str, limit: usize) -> Vec<GameTranslation> {
    let mut scored: Vec<(u8, usize, &TranslationRow)> = Vec::new();
    for row in rows {
        let rank = if row.es_norm == q || row.en_norm == q || row.fr_norm == q {
            0
        } else if row.es_norm.starts_with(q) || row.en_norm.starts_with(q) || row.fr_norm.starts_with(q) {
            1
        } else if row.es_norm.contains(q) || row.en_norm.contains(q) || row.fr_norm.contains(q) {
            2
        } else {
            continue;
        };
        scored.push((rank, row.es.len(), row));
    }
    scored.sort_by(|a, b| a.0.cmp(&b.0).then(a.1.cmp(&b.1)).then(a.2.es.cmp(&b.2.es)));
    scored
        .into_iter()
        .take(limit)
        .map(|(_, _, r)| GameTranslation {
            kind: r.kind.to_string(),
            es: r.es.clone(),
            en: r.en.clone(),
            fr: r.fr.clone(),
            description: r.description.clone(),
        })
        .collect()
}

/// `content.<kind>.<id>=Name` in both languages, joined by id. Gendered names
/// (`{[1*]?a:o}` templates) are left out: they don't read as one name.
fn name_map(en: &str, target: &str, kind: u32) -> HashMap<String, String> {
    let prefix = format!("content.{kind}.");
    let names = |text: &str| -> HashMap<String, String> {
        text.lines()
            .filter_map(|line| line.strip_prefix(prefix.as_str())?.split_once('='))
            .map(|(id, name)| (id.to_string(), name.trim().replace('\\', "")))
            .filter(|(_, name)| !name.is_empty() && !name.contains("{["))
            .collect()
    };
    let target = names(target);
    let mut map = HashMap::new();
    for (id, name) in names(en) {
        if let Some(local) = target.get(&id) {
            // Several ids can share an English name: keep the lowest id's, the same every time.
            map.entry(name.to_lowercase()).and_modify(|kept: &mut (u64, String)| {
                let id = id.parse().unwrap_or(u64::MAX);
                if id < kept.0 { *kept = (id, local.clone()); }
            }).or_insert((id.parse().unwrap_or(u64::MAX), local.clone()));
        }
    }
    map.into_iter().map(|(name, (_, local))| (name, local)).collect()
}

/// The fight challenges of the player's install in `lang` (`content.140`–`142`). Read at use,
/// never bundled; empty without an install.
pub fn challenge_texts(install: &Path, lang: &str) -> Vec<super::challenge::ChallengeText> {
    game_texts(&install.join("contents"), lang).map(|text| super::challenge::challenge_rows(&text)).unwrap_or_default()
}

/// The game's tips (`content.156.<id>`) in `lang`, as written (markup included), by id.
/// Guía › Qué hago shows them; the web filters and formats them. Read at use, never bundled.
pub fn game_tips(install: &Path, lang: &str) -> Vec<(i64, String)> {
    game_texts(&install.join("contents"), lang).map_or_else(Vec::new, |text| texts_of_kind(&text, 156))
}

/// Official state/sublimation descriptions (`content.9.<state_id>`) from the player's install,
/// cleaned of HTML markup. Read at use for Encantamientos tooltips; never bundled.
pub fn state_texts_by_id(install: &Path, lang: &str) -> HashMap<u32, String> {
    game_texts(&install.join("contents"), lang).map_or_else(HashMap::new, |text| parse_state_texts(&text))
}

fn parse_state_texts(text: &str) -> HashMap<u32, String> {
    let mut map = HashMap::new();
    for line in text.lines() {
        let Some(rest) = line.strip_prefix("content.9.") else { continue };
        let Some((id, raw)) = rest.split_once('=') else { continue };
        let Ok(id) = id.parse::<u32>() else { continue };
        let mut out = String::with_capacity(raw.len());
        let mut in_tag = false;
        for c in raw.replace("\\n", " · ").chars() {
            match c {
                '<' => in_tag = true,
                '>' if in_tag => in_tag = false,
                _ if !in_tag => out.push(c),
                _ => {}
            }
        }
        let cleaned = out.split_whitespace().collect::<Vec<_>>().join(" ");
        if !cleaned.is_empty() {
            map.insert(id, cleaned);
        }
    }
    map
}

fn texts_of_kind(text: &str, kind: u32) -> Vec<(i64, String)> {
    let prefix = format!("content.{kind}.");
    let mut rows: Vec<(i64, String)> = text
        .lines()
        .filter_map(|line| line.strip_prefix(prefix.as_str())?.split_once('='))
        .filter_map(|(id, value)| Some((id.parse().ok()?, value.trim().to_string())))
        .filter(|(_, value): &(i64, String)| !value.is_empty())
        .collect();
    rows.sort_by_key(|(id, _)| *id);
    rows
}

fn load_state_icons(gui: &Path, texts: &[String]) -> HashMap<String, u32> {
    let Ok(entries) = zip_entries(gui) else { return HashMap::new() };
    let with_icon: std::collections::HashSet<u32> = entries
        .iter()
        .filter_map(|e| e.name.strip_prefix("icons/states/")?.strip_suffix(".tga")?.parse().ok())
        .collect();
    let mut map = HashMap::new();
    for text in texts {
        for (name, id) in state_names(text, &with_icon) {
            map.entry(name).or_insert(id);
        }
    }
    map
}

/// State name → its explanation. A state's own text (`content.9.<id>`, lowest id) comes first;
/// most class states have none, but they share their name with the passive or spell that gives
/// them (Huidizo, Maestro Tymador…), so that one's text (`content.4.<id>`) is used, the highest
/// id as reworked spells keep the old one too. Markup goes; texts with the game's number or
/// gender placeholders (`[#1]`, `{[…]}`) are left out, as they don't read without the game.
fn state_descriptions(text: &str) -> HashMap<String, String> {
    let mut kinds: HashMap<&str, Vec<(i64, &str)>> = HashMap::new();
    for line in text.lines() {
        let Some(rest) = line.strip_prefix("content.") else { continue };
        let Some((kind, rest)) = rest.split_once('.') else { continue };
        if !matches!(kind, "3" | "4" | "8" | "9") {
            continue;
        }
        let Some((id, value)) = rest.split_once('=') else { continue };
        let Ok(id) = id.parse::<i64>() else { continue };
        kinds.entry(kind).or_default().push((id, value));
    }
    let by_id = |kind: &str| -> HashMap<i64, &str> { kinds.get(kind).map(|v| v.iter().copied().collect()).unwrap_or_default() };
    let (spell_text, state_text) = (by_id("4"), by_id("9"));
    let readable = |raw: &str| -> Option<String> {
        let mut out = String::with_capacity(raw.len());
        let mut in_tag = false;
        for c in raw.replace("\\n", " ").chars() {
            match c {
                '<' => in_tag = true,
                '>' if in_tag => in_tag = false,
                _ if !in_tag => out.push(c),
                _ => {}
            }
        }
        let out = out.split_whitespace().collect::<Vec<_>>().join(" ");
        (!out.is_empty() && !out.contains("[#") && !out.contains("{[") && !out.contains('[')).then_some(out)
    };
    let mut spells: HashMap<String, (i64, String)> = HashMap::new();
    for &(id, name) in kinds.get("3").into_iter().flatten() {
        let Some(description) = spell_text.get(&id).and_then(|raw| readable(raw)) else { continue };
        let entry = spells.entry(normalize_state(name)).or_insert((id, description.clone()));
        if id > entry.0 {
            *entry = (id, description);
        }
    }
    let mut own: HashMap<String, (i64, String)> = HashMap::new();
    for &(id, name) in kinds.get("8").into_iter().flatten() {
        let Some(description) = state_text.get(&id).and_then(|raw| readable(raw)) else { continue };
        let entry = own.entry(normalize_state(name)).or_insert((id, description.clone()));
        if id < entry.0 {
            *entry = (id, description);
        }
    }
    let mut map: HashMap<String, String> = HashMap::new();
    for &(_, name) in kinds.get("8").into_iter().flatten() {
        let key = normalize_state(name);
        if map.contains_key(&key) {
            continue;
        }
        if let Some((_, description)) = own.get(&key).or_else(|| spells.get(&key)) {
            map.insert(key, description.clone());
        }
    }
    map
}

/// `content.8.<id>=Name` lines whose id has an icon. The lowest id wins for a name.
fn state_names(text: &str, with_icon: &std::collections::HashSet<u32>) -> HashMap<String, u32> {
    let mut map: HashMap<String, u32> = HashMap::new();
    for line in text.lines() {
        let Some(rest) = line.strip_prefix("content.8.") else { continue };
        let Some((id, name)) = rest.split_once('=') else { continue };
        let Ok(id) = id.parse::<u32>() else { continue };
        if !with_icon.contains(&id) || name.trim().is_empty() {
            continue;
        }
        map.entry(normalize_state(name)).and_modify(|v| *v = (*v).min(id)).or_insert(id);
    }
    map
}

/// Monster id (last five digits) → picture id. The lowest picture wins for ids
/// that several families share.
fn monster_picture_ids(names: impl Iterator<Item = String>) -> HashMap<u32, u64> {
    let mut map: HashMap<u32, u64> = HashMap::new();
    for name in names {
        let Some(stem) = name.strip_suffix(".anm") else { continue };
        if stem.contains('/') || stem.len() < 6 {
            continue;
        }
        let Ok(picture) = stem.parse::<u64>() else { continue };
        let monster = (picture % 100_000) as u32;
        map.entry(monster)
            .and_modify(|p| *p = (*p).min(picture))
            .or_insert(picture);
    }
    map
}

#[derive(Debug, Clone)]
struct ZipEntry {
    name: String,
    method: u16,
    compressed: u64,
    local_offset: u64,
}

fn le16(b: &[u8], at: usize) -> u16 {
    u16::from_le_bytes([b[at], b[at + 1]])
}

fn le32(b: &[u8], at: usize) -> u32 {
    u32::from_le_bytes([b[at], b[at + 1], b[at + 2], b[at + 3]])
}

/// Reads the central directory of a zip (or jar) file.
fn zip_entries(path: &Path) -> std::io::Result<Vec<ZipEntry>> {
    let bad = || std::io::Error::new(std::io::ErrorKind::InvalidData, "zip");
    let mut file = File::open(path)?;
    let len = file.metadata()?.len();
    let tail_len = len.min(66_000);
    file.seek(SeekFrom::Start(len - tail_len))?;
    let mut tail = vec![0; tail_len as usize];
    file.read_exact(&mut tail)?;
    let eocd = (0..tail.len().saturating_sub(21))
        .rev()
        .find(|&i| le32(&tail, i) == 0x0605_4b50)
        .ok_or_else(bad)?;
    let count = le16(&tail, eocd + 10) as usize;
    let dir_size = le32(&tail, eocd + 12) as usize;
    let dir_offset = le32(&tail, eocd + 16) as u64;
    if dir_size > 32 * 1024 * 1024 || dir_offset.saturating_add(dir_size as u64) > len {
        return Err(bad());
    }
    file.seek(SeekFrom::Start(dir_offset))?;
    let mut dir = vec![0; dir_size];
    file.read_exact(&mut dir)?;
    let mut entries = Vec::with_capacity(count);
    let mut at = 0;
    while at + 46 <= dir.len() && le32(&dir, at) == 0x0201_4b50 {
        let name_len = le16(&dir, at + 28) as usize;
        let extra_len = le16(&dir, at + 30) as usize;
        let comment_len = le16(&dir, at + 32) as usize;
        let name_end = (at + 46 + name_len).min(dir.len());
        entries.push(ZipEntry {
            name: String::from_utf8_lossy(&dir[at + 46..name_end]).into_owned(),
            method: le16(&dir, at + 10),
            compressed: le32(&dir, at + 20) as u64,
            local_offset: le32(&dir, at + 42) as u64,
        });
        at += 46 + name_len + extra_len + comment_len;
    }
    Ok(entries)
}

fn read_entry(path: &Path, entry: &ZipEntry) -> std::io::Result<Vec<u8>> {
    let bad = || std::io::Error::new(std::io::ErrorKind::InvalidData, "zip entry");
    if entry.compressed > 16 * 1024 * 1024 {
        return Err(bad());
    }
    let mut file = File::open(path)?;
    file.seek(SeekFrom::Start(entry.local_offset))?;
    let mut header = [0; 30];
    file.read_exact(&mut header)?;
    if le32(&header, 0) != 0x0403_4b50 {
        return Err(bad());
    }
    let skip = le16(&header, 26) as i64 + le16(&header, 28) as i64;
    file.seek(SeekFrom::Current(skip))?;
    let mut data = vec![0; entry.compressed as usize];
    file.read_exact(&mut data)?;
    match entry.method {
        0 => Ok(data),
        8 => miniz_oxide::inflate::decompress_to_vec_with_limit(&data, 64 * 1024 * 1024).map_err(|_| bad()),
        _ => Err(bad()),
    }
}

/// Uncompressed 24/32-bit true-colour TGA → RGBA PNG.
fn tga_to_png(tga: &[u8]) -> Option<Vec<u8>> {
    let (width, height, rgba) = tga_rgba(tga)?;
    rgba_png(width, height, &rgba)
}

/// Uncompressed true-colour TGA to RGBA rows, top row first.
fn tga_rgba(tga: &[u8]) -> Option<(usize, usize, Vec<u8>)> {
    if tga.len() < 18 || tga[1] != 0 || tga[2] != 2 {
        return None;
    }
    let width = u16::from_le_bytes([tga[12], tga[13]]) as usize;
    let height = u16::from_le_bytes([tga[14], tga[15]]) as usize;
    let bpp = tga[16] as usize / 8;
    if !(bpp == 3 || bpp == 4) || width == 0 || height == 0 || width > 2048 || height > 2048 {
        return None;
    }
    let top_down = tga[17] & 0x20 != 0;
    let start = 18 + tga[0] as usize;
    let pixels = tga.get(start..start + width * height * bpp)?;
    let mut rgba = vec![0u8; width * height * 4];
    for y in 0..height {
        let src_row = if top_down { y } else { height - 1 - y };
        for x in 0..width {
            let s = (src_row * width + x) * bpp;
            let d = (y * width + x) * 4;
            rgba[d] = pixels[s + 2];
            rgba[d + 1] = pixels[s + 1];
            rgba[d + 2] = pixels[s];
            rgba[d + 3] = if bpp == 4 { pixels[s + 3] } else { 255 };
        }
    }
    Some((width, height, rgba))
}

fn rgba_png(width: usize, height: usize, rgba: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut out, width as u32, height as u32);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().ok()?;
        writer.write_image_data(rgba).ok()?;
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn monster_id_is_the_last_five_digits_of_the_picture() {
        let names = ["155202566.anm", "155202567.anm", "100503798.anm", "190002566.anm", "readme.txt"];
        let map = monster_picture_ids(names.iter().map(|s| s.to_string()));
        assert_eq!(map.get(&2566), Some(&155202566));
        assert_eq!(map.get(&2567), Some(&155202567));
        assert_eq!(map.get(&3798), Some(&100503798));
        assert_eq!(map.len(), 3);
    }

    #[test]
    fn state_names_map_to_ids_that_have_an_icon() {
        let text = "content.8.3114=Punto Débil\ncontent.8.752=Escaldado\ncontent.8.9000=Baliza Afilada\ncontent.8.8897=Baliza Afilada\ncontent.9.3114=texto";
        let with_icon = [3114, 8897, 9000].into_iter().collect();
        let map = state_names(text, &with_icon);
        assert_eq!(map.get("punto débil"), Some(&3114));
        assert_eq!(map.get("baliza afilada"), Some(&8897));
        assert_eq!(map.get("escaldado"), None, "no icon file for 752");
        assert_eq!(decode_properties(b"Jalat\\u00f3 y Jalat\xf3n"), "Jalató y Jalatón");
    }

    #[test]
    fn states_are_explained_by_their_own_text_or_by_the_newest_spell_of_the_same_name() {
        let text = [
            "content.8.752=Escaldado", "content.9.752=Los daños <b>indirectos</b> son mayores.",
            "content.8.3830=Huidizo", "content.3.2334=Huidizo", "content.4.2334=Empuja a los objetivos.",
            "content.8.3828=Maestro Tymador", "content.3.2335=Maestro Tymador", "content.4.2335=Versión vieja.",
            "content.3.7091=Maestro Tymador", "content.4.7091=Acumula el estado al principio del turno.",
            "content.8.10=Armado", "content.9.10=[#1]% de armadura",
            "content.8.11=Solo", "content.3.11=Otro", "content.4.11=Texto de otro hechizo.",
        ]
        .join("\n");
        let map = state_descriptions(&text);
        assert_eq!(map.get("escaldado").map(String::as_str), Some("Los daños indirectos son mayores."));
        assert_eq!(map.get("huidizo").map(String::as_str), Some("Empuja a los objetivos."));
        assert_eq!(map.get("maestro tymador").map(String::as_str), Some("Acumula el estado al principio del turno."), "the reworked spell");
        assert_eq!(map.get("armado"), None, "placeholders don't read without the game");
        assert_eq!(map.get("solo"), None, "no state text and no spell of that name");
    }

    #[test]
    fn socket_icon_codes_map_to_the_game_files() {
        assert_eq!(shard_file(11).as_deref(), Some("theme/images/shardRedFull.tga"));
        assert_eq!(shard_file(30).as_deref(), Some("theme/images/shardBlueEmpty.tga"));
        assert_eq!(shard_file(41).as_deref(), Some("theme/images/shardWhiteFull.tga"));
        assert_eq!(shard_file(52).as_deref(), Some("theme/images/shardMultiHalf.tga"));
        assert_eq!(shard_file(12), None, "only the multicolour one has a half state");
        assert_eq!(shard_file(61), None);
        assert_eq!(shard_file(1), None);
    }

    #[test]
    fn tips_are_the_texts_of_their_kind_in_id_order() {
        let text = "content.156.12=Segundo\ncontent.156.3=Primero <b>x</b>\ncontent.1560.1=Otro tipo\ncontent.156.9=\ncontent.155.3=Categoría";
        assert_eq!(texts_of_kind(text, 156), vec![(3, "Primero <b>x</b>".to_string()), (12, "Segundo".to_string())]);
    }

    #[test]
    fn utf8_game_texts_keep_their_accents() {
        // Current i18n jars are UTF-8: read as Latin-1, «Débil» became «DÃ©bil» and lost its icon.
        assert_eq!(decode_properties("content.8.1=Punto Débil".as_bytes()), "content.8.1=Punto Débil");
    }

    #[test]
    fn quest_names_go_from_english_to_the_app_language_by_quest_id() {
        let en = "content.62.238=Pokemob: Discovering Gobballs\ncontent.62.9=Etnop's Challenge\ncontent.62.5=Only English\ncontent.63.9=Description";
        let es = "content.62.238=Pokemob: Descubrimiento de los jalatós\ncontent.62.9=El reto de Etnop\ncontent.63.9=Descripción";
        let map = name_map(en, es, 62);
        assert_eq!(map.get("etnop's challenge").map(String::as_str), Some("El reto de Etnop"));
        assert_eq!(map.get("pokemob: discovering gobballs").map(String::as_str), Some("Pokemob: Descubrimiento de los jalatós"));
        assert_eq!(map.len(), 2, "no Spanish text, no entry; descriptions aren't names");
    }

    #[test]
    fn shared_english_names_keep_the_lowest_id_and_gendered_names_are_skipped() {
        let en = "content.15.30=Laugh\ncontent.15.8=Laugh\ncontent.34.1={[1*]?Huntress:Hunter}";
        let es = "content.15.30=Carcajada\ncontent.15.8=Risa\ncontent.34.1={[1*]?Cazadora:Cazador}";
        assert_eq!(name_map(en, es, 15).get("laugh").map(String::as_str), Some("Risa"));
        assert!(name_map(en, es, 34).is_empty());
    }

    #[test]
    fn local_translator_matches_es_en_fr_and_cleans_descriptions() {
        let es = "content.15.10=Sello fulgurante\ncontent.16.10=<b>Anillo</b> legendario.\ncontent.3.20=Pulsar\ncontent.4.20=Gasta todos los PA.\ncontent.62.5=En busca del Dofus\ncontent.63.5=<i>Explora</i> la isla.\n";
        let en = "content.15.10=Fulgurant Seal\ncontent.3.20=Pulsar\ncontent.62.5=Quest for the Dofus\n";
        let fr = "content.15.10=Sceau Fulgurant\ncontent.3.20=Pulsar\ncontent.62.5=En quête du Dofus\n";

        let rows = build_translation_index(es, en, fr);
        let hits = search_translation_rows(&rows, "fulgurant", 10);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].kind, "Objeto");
        assert_eq!(hits[0].es, "Sello fulgurante");
        assert_eq!(hits[0].en, "Fulgurant Seal");
        assert_eq!(hits[0].fr, "Sceau Fulgurant");
        assert_eq!(hits[0].description.as_deref(), Some("Anillo legendario."));

        let descs = quest_description_map(en, es);
        assert_eq!(descs.get("quest for the dofus").map(String::as_str), Some("Explora la isla."));

        let states = parse_state_texts("content.9.5981=<b>+1 PA</b>\\n+10% Daños infligidos\n");
        assert_eq!(states.get(&5981).map(String::as_str), Some("+1 PA · +10% Daños infligidos"));
    }

    #[test]
    fn atlas_cells_are_cut_at_the_transparent_gaps() {
        // 2 px wide, 7 rows: icon A in rows 1..3, icon B in rows 4..7 (3 rows).
        let (width, height) = (2, 7);
        let mut rgba = vec![0u8; width * height * 4];
        for y in [1, 2, 4, 5, 6] {
            for x in 0..width {
                rgba[(y * width + x) * 4 + 3] = 255;
            }
        }
        let decode = |png: Vec<u8>| {
            let mut reader = png::Decoder::new(std::io::Cursor::new(png)).read_info().unwrap();
            let mut buf = vec![0; reader.output_buffer_size().unwrap()];
            let info = reader.next_frame(&mut buf).unwrap();
            (info.width, info.height)
        };
        assert_eq!(decode(atlas_cell(width, height, &rgba, 0, 2).unwrap()), (2, 2));
        assert_eq!(decode(atlas_cell(width, height, &rgba, 1, 2).unwrap()), (3, 3), "square cell");
        assert!(atlas_cell(width, height, &rgba, 0, 14).is_none(), "an atlas that changed shape gives nothing");
    }

    #[test]
    fn bottom_up_tga_becomes_a_png() {
        // 1×2 image, bottom-up: the first stored pixel is the bottom one.
        let mut tga = vec![0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0, 32, 8];
        tga.extend_from_slice(&[255, 0, 0, 255]); // bottom: blue
        tga.extend_from_slice(&[0, 0, 255, 128]); // top: red, half transparent
        let png = tga_to_png(&tga).expect("png");
        assert_eq!(&png[1..4], b"PNG");
        let decoder = png::Decoder::new(std::io::Cursor::new(png));
        let mut reader = decoder.read_info().unwrap();
        let mut buf = vec![0; reader.output_buffer_size().unwrap()];
        reader.next_frame(&mut buf).unwrap();
        assert_eq!(&buf[..8], &[255, 0, 0, 128, 0, 0, 255, 255]);
    }

    /// Reads the real Wakfu install of this PC. Run with `--ignored`.
    #[test]
    #[ignore]
    fn reads_the_installed_game() {
        let installs = crate::combat::log_reader::wakfu_install_dirs(
            &crate::combat::log_reader::CandidateRoots::from_env(),
        );
        let assets = GameAssets::load(&installs);
        assert!(assets.is_loaded(), "no install in {installs:?}");
        println!("monsters: {}", assets.monster_count());
        assert_eq!(assets.monster_icon_url(2566).as_deref(), Some("https://static.ankama.com/wakfu/portal/game/monster/42/155202566.png"));
        let dir = std::env::temp_dir().join("elioscope-portrait-test");
        let _ = fs::remove_dir_all(&dir);
        let png = assets.portrait_png(8, 1, &dir).expect("iop portrait");
        assert_eq!(&png[1..4], b"PNG");
        fs::write(dir.join("iop.png"), &png).unwrap();
        println!("portrait: {}", dir.join("iop.png").display());
        for job in JOB_ATLAS_ORDER {
            let png = assets.job_png(job, &dir).unwrap_or_else(|| panic!("job icon {job}"));
            assert_eq!(&png[1..4], b"PNG");
        }
        println!("job icons: {}", dir.join("jobs").display());
    }
}
