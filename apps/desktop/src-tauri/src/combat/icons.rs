//! Multilingual spell, class, and item icon catalog + hybrid Cloud / Local Pack cache.
//!
//! Zero copyrighted game art is bundled in Elioscope's binary or Git repo:
//! - In **Cloud Mode** (default, lightweight), icons load directly from Ankama's official
//!   static CDN (`static.ankama.com/wakfu/portal/game/spell/<id>.png`,
//!   `static.ankama.com/wakfu/portal/game/item/42/<gfxId>.png`) and `vertylo.github.io/wakassets/`.
//! - In **Local Pack Mode** (data-saver / offline), Elioscope caches downloaded PNGs in
//!   `%APPDATA%/Elioscope/icon-cache/` and serves them from the local overlay HTTP server.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, PoisonError, RwLock};

use super::game_assets::GameAssets;

const SPELL_CATALOG_JSON: &str = include_str!("../../data/spell-icons-catalog.json");
const ITEM_CATALOG_JSON: &str = include_str!("../../data/item-icons-catalog.json");
const SPELL_DESCS_JSON: &str = include_str!("../../data/spell-descriptions-es.json");

pub const ANKAMA_SPELL_CDN: &str = "https://static.ankama.com/wakfu/portal/game/spell";
pub const ANKAMA_ITEM_CDN: &str = "https://static.ankama.com/wakfu/portal/game/item/42";
pub const ANKAMA_BREED_CDN: &str =
    "https://static.ankama.com/wakfu/ng/modules/mmorpg/encyclopedia/breeds/assets";

const BREEDS: [(u32, &str); 19] = [
    (1, "feca"),
    (2, "osamodas"),
    (3, "enutrof"),
    (4, "sram"),
    (5, "xelor"),
    (6, "ecaflip"),
    (7, "eniripsa"),
    (8, "iop"),
    (9, "cra"),
    (10, "sadida"),
    (11, "sacrieur"),
    (12, "pandawa"),
    (13, "roublard"),
    (14, "zobal"),
    (15, "ouginak"),
    (16, "steamer"),
    (18, "eliotrope"),
    (19, "huppermage"),
    (20, "bellaphone"),
];

#[derive(Debug, Deserialize)]
struct RawSpellCatalog {
    classes: HashMap<String, HashMap<String, String>>,
    global: HashMap<String, String>,
}

pub struct IconCatalog {
    classes: HashMap<String, HashMap<String, String>>,
    global: HashMap<String, String>,
    items: HashMap<String, u64>,
    descriptions: HashMap<String, String>,
    cache_dir: PathBuf,
    /// Monster pictures and class portraits read from the local Wakfu install.
    game: RwLock<GameAssets>,
    /// Characters whose portrait is the female one.
    female: RwLock<std::collections::HashSet<String>>,
    /// State → spell that applied it, learned from the log (`state-spells.json`).
    state_spells: RwLock<HashMap<String, String>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IconCacheStatus {
    pub mode: String,
    pub cache_dir: String,
    pub cached_spells: usize,
    pub total_spells: usize,
    /// Spells whose picture Ankama does not publish (HTTP 4xx); not retried.
    pub unavailable_spells: usize,
    pub cached_breeds: usize,
    pub cached_items: usize,
    pub downloading: bool,
    pub downloaded_now: usize,
    pub download_total: usize,
}

#[derive(Default)]
pub struct PackDownloadProgress {
    pub active: AtomicBool,
    pub done: AtomicUsize,
    pub total: AtomicUsize,
}

pub fn normalize_key(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut prev_space = true;
    for ch in text.trim().chars() {
        let mapped = match ch {
            'á' | 'à' | 'â' | 'ä' | 'ã' | 'Á' | 'À' | 'Â' | 'Ä' | 'Ã' => 'a',
            'é' | 'è' | 'ê' | 'ë' | 'É' | 'È' | 'Ê' | 'Ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' | 'Í' | 'Ì' | 'Î' | 'Ï' => 'i',
            'ó' | 'ò' | 'ô' | 'ö' | 'õ' | 'Ó' | 'Ò' | 'Ô' | 'Ö' | 'Õ' => 'o',
            'ú' | 'ù' | 'û' | 'ü' | 'Ú' | 'Ù' | 'Û' | 'Ü' => 'u',
            'ñ' | 'Ñ' => 'n',
            'ç' | 'Ç' => 'c',
            'œ' | 'Œ' => {
                out.push_str("oe");
                prev_space = false;
                continue;
            }
            'æ' | 'Æ' => {
                out.push_str("ae");
                prev_space = false;
                continue;
            }
            '\u{2018}' | '\u{2019}' | '`' => '\'',
            c if c.is_whitespace() => {
                if !prev_space {
                    out.push(' ');
                    prev_space = true;
                }
                continue;
            }
            c => c.to_ascii_lowercase(),
        };
        out.push(mapped);
        prev_space = false;
    }
    out.trim().to_string()
}

impl IconCatalog {
    pub fn load(cache_dir: PathBuf) -> Self {
        let raw_spells: RawSpellCatalog =
            serde_json::from_str(SPELL_CATALOG_JSON).unwrap_or_else(|_| RawSpellCatalog {
                classes: HashMap::new(),
                global: HashMap::new(),
            });
        let items: HashMap<String, u64> =
            serde_json::from_str(ITEM_CATALOG_JSON).unwrap_or_default();
        let descriptions: HashMap<String, String> =
            serde_json::from_str(SPELL_DESCS_JSON).unwrap_or_default();
        Self {
            classes: raw_spells.classes,
            global: raw_spells.global,
            items,
            descriptions,
            game: RwLock::new(GameAssets::default()),
            female: RwLock::new(Default::default()),
            state_spells: RwLock::new(
                fs::read_to_string(cache_dir.join("state-spells.json"))
                    .ok()
                    .and_then(|t| serde_json::from_str(&t).ok())
                    .unwrap_or_default(),
            ),
            cache_dir,
        }
    }

    /// Install whose pictures are in use, if any.
    pub fn game_install(&self) -> Option<PathBuf> {
        self.game.read().unwrap_or_else(PoisonError::into_inner).install.clone()
    }

    pub fn set_game_assets(&self, assets: GameAssets) {
        *self.game.write().unwrap_or_else(PoisonError::into_inner) = assets;
    }

    /// Picture of a monster from its `[_FL_]` breed number.
    pub fn monster_icon_url(&self, monster_id: u32) -> Option<String> {
        self.game
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .monster_icon_url(monster_id)
    }

    /// True when the local Wakfu install gave us the class faces (`gui.jar` found).
    pub fn has_portraits(&self) -> bool {
        self.game.read().unwrap_or_else(PoisonError::into_inner).has_portraits()
    }

    /// Round class face of the class selection screen, served by the local server.
    /// The file is `<breed * 10 + sex>.png`, as in the game (0 male, 1 female).
    pub fn portrait_url(&self, breed_id: u32, name: &str, local_base: Option<&str>) -> Option<String> {
        let base = local_base?;
        Self::class_key_of_breed(breed_id)?;
        let code = breed_id * 10 + u32::from(self.is_female(name));
        self.game
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .has_portraits()
            .then(|| format!("{base}/icons/portrait/{code}.png"))
    }

    /// Icon of a state (by its name in the log), extracted from the game.
    pub fn state_icon_url(&self, state_name: &str, local_base: Option<&str>) -> Option<String> {
        let base = local_base?;
        let id = self.game.read().unwrap_or_else(PoisonError::into_inner).state_icon_id(state_name)?;
        Some(format!("{base}/icons/state/{id}.png"))
    }

    /// What a state does, from the game's texts (`GameAssets::state_description`).
    pub fn state_description(&self, state_name: &str) -> Option<String> {
        self.game.read().unwrap_or_else(PoisonError::into_inner).state_description(state_name).map(str::to_string)
    }

    /// Icon of a passive or effect: its spell icon, else its state icon.
    pub fn effect_icon_url(
        &self,
        breed_id: Option<u32>,
        name: &str,
        prefer_local: bool,
        local_base: Option<&str>,
    ) -> Option<String> {
        self.spell_icon_url(breed_id, name, prefer_local, local_base)
            .or_else(|| self.state_icon_url(name, local_base))
    }

    pub fn learned_state_spell(&self, state: &str) -> Option<String> {
        self.state_spells.read().unwrap_or_else(PoisonError::into_inner).get(state).cloned()
    }

    /// Keeps the first spell seen for each state, and saves when something is new.
    pub fn learn_state_spells(&self, pairs: &[(String, String)]) {
        if pairs.is_empty() {
            return;
        }
        let mut map = self.state_spells.write().unwrap_or_else(PoisonError::into_inner);
        let mut changed = false;
        for (state, spell) in pairs {
            if !map.contains_key(state) {
                map.insert(state.clone(), spell.clone());
                changed = true;
            }
        }
        if changed {
            let _ = fs::create_dir_all(&self.cache_dir);
            if let Ok(text) = serde_json::to_string_pretty(&*map) {
                let _ = fs::write(self.cache_dir.join("state-spells.json"), text);
            }
        }
    }

    pub fn is_female(&self, name: &str) -> bool {
        self.female.read().unwrap_or_else(PoisonError::into_inner).contains(name)
    }

    pub fn set_female_characters(&self, names: &[String]) {
        *self.female.write().unwrap_or_else(PoisonError::into_inner) = names.iter().cloned().collect();
    }

    pub fn spell_description(&self, spell_name: &str) -> Option<&str> {
        let key = normalize_key(spell_name);
        if key.is_empty() {
            return None;
        }
        self.descriptions.get(&key).map(String::as_str)
    }

    pub fn class_key_of_breed(breed_id: u32) -> Option<&'static str> {
        BREEDS
            .iter()
            .find(|(id, _)| *id == breed_id)
            .map(|(_, name)| *name)
    }

    pub fn spell_icon_id(&self, breed_id: Option<u32>, spell_name: &str) -> Option<String> {
        let key = normalize_key(spell_name);
        if key.is_empty() {
            return None;
        }
        if let Some(cls) = breed_id.and_then(Self::class_key_of_breed) {
            if let Some(id) = self.classes.get(cls).and_then(|m| m.get(&key)) {
                return Some(id.clone());
            }
        }
        self.global.get(&key).cloned()
    }

    pub fn item_gfx_id(&self, item_name: &str) -> Option<u64> {
        let key = normalize_key(item_name);
        if key.is_empty() {
            return None;
        }
        self.items.get(&key).copied()
    }

    pub fn spell_icon_url(
        &self,
        breed_id: Option<u32>,
        spell_name: &str,
        prefer_local: bool,
        local_base: Option<&str>,
    ) -> Option<String> {
        let icon_id = self.spell_icon_id(breed_id, spell_name)?;
        if prefer_local {
            if let Some(base) = local_base {
                if self.local_spell_path(&icon_id).is_file() {
                    return Some(format!("{base}/icons/spell/{icon_id}.png"));
                }
            }
        }
        Some(format!("{ANKAMA_SPELL_CDN}/{icon_id}.png"))
    }

    pub fn item_icon_url(
        &self,
        item_name: &str,
        prefer_local: bool,
        local_base: Option<&str>,
    ) -> Option<String> {
        let gfx_id = self.item_gfx_id(item_name)?;
        if prefer_local {
            if let Some(base) = local_base {
                if self.local_item_path(gfx_id).is_file() {
                    return Some(format!("{base}/icons/item/{gfx_id}.png"));
                }
            }
        }
        Some(format!("{ANKAMA_ITEM_CDN}/{gfx_id}.png"))
    }

    pub fn breed_icon_url(
        &self,
        breed_id: u32,
        prefer_local: bool,
        local_base: Option<&str>,
    ) -> Option<String> {
        let class_key = Self::class_key_of_breed(breed_id)?;
        if prefer_local {
            if let Some(base) = local_base {
                if self.local_breed_path(breed_id).is_file() {
                    return Some(format!("{base}/icons/breed/{breed_id}.png"));
                }
            }
        }
        Some(format!("{ANKAMA_BREED_CDN}/logo-{class_key}.png"))
    }

    pub fn local_spell_path(&self, icon_id: &str) -> PathBuf {
        self.cache_dir.join("spells").join(format!("{icon_id}.png"))
    }

    pub fn local_item_path(&self, gfx_id: u64) -> PathBuf {
        self.cache_dir.join("items").join(format!("{gfx_id}.png"))
    }

    pub fn local_breed_path(&self, breed_id: u32) -> PathBuf {
        self.cache_dir.join("breeds-v2").join(format!("{breed_id}.png"))
    }

    pub fn read_cached_icon(&self, kind: &str, filename: &str) -> Option<Vec<u8>> {
        if !filename.ends_with(".png")
            || filename.contains('/')
            || filename.contains('\\')
            || filename.contains("..")
        {
            return None;
        }
        let stem = filename.strip_suffix(".png")?;
        if !stem.chars().all(|c| c.is_ascii_digit()) {
            return None;
        }
        if kind == "portrait" {
            let code: u32 = stem.parse().ok()?;
            let (breed_id, sex) = (code / 10, code % 10);
            if sex > 1 {
                return None;
            }
            Self::class_key_of_breed(breed_id)?;
            return self
                .game
                .read()
                .unwrap_or_else(PoisonError::into_inner)
                .portrait_png(breed_id, sex, &self.cache_dir);
        }
        if kind == "job" {
            let id: u32 = stem.parse().ok()?;
            return self
                .game
                .read()
                .unwrap_or_else(PoisonError::into_inner)
                .job_png(id, &self.cache_dir);
        }
        if kind == "shard" {
            let code: u32 = stem.parse().ok()?;
            return self
                .game
                .read()
                .unwrap_or_else(PoisonError::into_inner)
                .shard_png(code, &self.cache_dir);
        }
        if kind == "state" {
            let id: u32 = stem.parse().ok()?;
            return self
                .game
                .read()
                .unwrap_or_else(PoisonError::into_inner)
                .state_png(id, &self.cache_dir);
        }
        let subdir = match kind {
            "spell" => "spells",
            "item" => "items",
            "breed" => "breeds-v2",
            _ => return None,
        };
        let path = self.cache_dir.join(subdir).join(filename);
        fs::read(path).ok()
    }

    pub fn unique_spell_ids(&self) -> Vec<String> {
        // Some spells are only listed under their class.
        let mut ids: Vec<String> = self
            .global
            .values()
            .chain(self.classes.values().flat_map(|m| m.values()))
            .filter(|id| id.chars().all(|c| c.is_ascii_digit()))
            .cloned()
            .collect();
        ids.sort();
        ids.dedup();
        ids
    }

    pub fn status(&self, mode: &str, progress: &PackDownloadProgress) -> IconCacheStatus {
        let count_pngs = |sub: &str| -> usize {
            fs::read_dir(self.cache_dir.join(sub))
                .map(|rd| {
                    rd.filter_map(Result::ok)
                        .filter(|e| e.path().extension().is_some_and(|x| x == "png"))
                        .count()
                })
                .unwrap_or(0)
        };
        let spells_dir = self.cache_dir.join("spells");
        let unavailable = read_unavailable(&spells_dir);
        let ids = self.unique_spell_ids();
        let cached = ids
            .iter()
            .filter(|id| spells_dir.join(format!("{id}.png")).is_file())
            .count();
        let unavailable_count = ids.iter().filter(|id| unavailable.contains(*id)).count();
        IconCacheStatus {
            mode: mode.to_string(),
            cache_dir: self.cache_dir.display().to_string(),
            cached_spells: cached,
            total_spells: ids.len() - unavailable_count,
            unavailable_spells: unavailable_count,
            cached_breeds: count_pngs("breeds-v2"),
            cached_items: count_pngs("items"),
            downloading: progress.active.load(Ordering::Relaxed),
            downloaded_now: progress.done.load(Ordering::Relaxed),
            download_total: progress.total.load(Ordering::Relaxed),
        }
    }

    /// Downloads the complete spell + class icon pack into `%APPDATA%/Elioscope/icon-cache/`
    /// directly from official Ankama CDN + wakassets so the app works with zero mobile data later.
    pub fn spawn_download_pack(
        self: &Arc<Self>,
        progress: Arc<PackDownloadProgress>,
    ) -> Result<(), String> {
        if progress.active.swap(true, Ordering::SeqCst) {
            return Ok(());
        }
        let catalog = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            let spells_dir = catalog.cache_dir.join("spells");
            let breeds_dir = catalog.cache_dir.join("breeds-v2");
            let _ = fs::create_dir_all(&spells_dir);
            let _ = fs::create_dir_all(&breeds_dir);

            let mut jobs: Vec<(String, PathBuf)> = Vec::new();
            for (breed_id, class_key) in BREEDS {
                let target = breeds_dir.join(format!("{breed_id}.png"));
                if !target.is_file() {
                    jobs.push((format!("{ANKAMA_BREED_CDN}/logo-{class_key}.png"), target));
                }
            }
            let unavailable = read_unavailable(&spells_dir);
            for id in catalog.unique_spell_ids() {
                let target = spells_dir.join(format!("{id}.png"));
                if !target.is_file() && !unavailable.contains(&id) {
                    jobs.push((format!("{ANKAMA_SPELL_CDN}/{id}.png"), target));
                }
            }

            progress.done.store(0, Ordering::Relaxed);
            progress.total.store(jobs.len(), Ordering::Relaxed);

            // Download with modest concurrency using native curl.exe (built into Windows 10/11).
            let mut active = tokio::task::JoinSet::new();
            for (url, dest) in jobs {
                while active.len() >= 8 {
                    let _ = active.join_next().await;
                    progress.done.fetch_add(1, Ordering::Relaxed);
                }
                active.spawn(async move {
                    // Ankama answers 4xx for pictures it does not publish:
                    // remember them so the next download does not retry forever.
                    if download_file(&url, &dest).await == Download::Unavailable {
                        if let (Some(dir), Some(stem)) = (dest.parent(), dest.file_stem()) {
                            mark_unavailable(dir, &stem.to_string_lossy());
                        }
                    }
                });
            }
            while active.join_next().await.is_some() {
                progress.done.fetch_add(1, Ordering::Relaxed);
            }
            progress.active.store(false, Ordering::SeqCst);
        });
        Ok(())
    }
}

const UNAVAILABLE_FILE: &str = "unavailable.txt";

fn read_unavailable(dir: &Path) -> std::collections::HashSet<String> {
    fs::read_to_string(dir.join(UNAVAILABLE_FILE))
        .unwrap_or_default()
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect()
}

fn mark_unavailable(dir: &Path, id: &str) {
    use std::io::Write;
    if let Ok(mut file) = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join(UNAVAILABLE_FILE))
    {
        let _ = writeln!(file, "{id}");
    }
}

#[derive(Debug, PartialEq, Eq)]
enum Download {
    Saved,
    /// The server answered 4xx/5xx (curl exit code 22).
    Unavailable,
    /// Network or timeout; worth trying again later.
    Failed,
}

async fn download_file(url: &str, dest: &Path) -> Download {
    let tmp = dest.with_extension("png.tmp");
    #[cfg(windows)]
    let curl = {
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        PathBuf::from(root).join("System32").join("curl.exe")
    };
    #[cfg(not(windows))]
    let curl = PathBuf::from("curl");
    let mut cmd = tokio::process::Command::new(curl);
    cmd.args([
        "-fsSL",
        "--max-time",
        "12",
        "-o",
        &tmp.to_string_lossy(),
        url,
    ]);
    #[cfg(windows)]
    {
        // CREATE_NO_WINDOW so curl never flashes a console window.
        cmd.creation_flags(0x0800_0000);
    }
    let status = cmd.status().await;
    let ok = status.as_ref().is_ok_and(|s| s.success());
    if ok && fs::metadata(&tmp).is_ok_and(|m| m.len() > 100) {
        let _ = fs::rename(&tmp, dest);
        return Download::Saved;
    }
    let _ = fs::remove_file(&tmp);
    if status.is_ok_and(|s| s.code() == Some(22)) {
        Download::Unavailable
    } else {
        Download::Failed
    }
}

#[cfg(test)]
mod tests {
    use super::{IconCatalog, normalize_key};
    use std::path::PathBuf;

    #[test]
    fn resolves_spanish_sram_spell_icons_from_embedded_catalog() {
        let catalog = IconCatalog::load(PathBuf::from("."));
        assert_eq!(normalize_key("Sangría Mortal"), "sangria mortal");
        assert_eq!(catalog.spell_icon_id(Some(4), "Primer Sangrado").as_deref(), Some("2423"));
        assert_eq!(catalog.spell_icon_id(Some(4), "Ataque Letal").as_deref(), Some("2421"));
        assert_eq!(catalog.spell_icon_id(Some(4), "Cleptosram").as_deref(), Some("2418"));
        assert_eq!(catalog.spell_icon_id(Some(4), "Hemofilia").as_deref(), Some("5123"));
    }
}
