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
            let state_icons = if gui.is_file() { load_state_icons(&contents, &gui) } else { HashMap::new() };
            return Self {
                install: Some(install.clone()),
                gui_jar: gui.is_file().then_some(gui),
                monster_pictures: monster_picture_ids(names),
                state_icons,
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

/// Java `.properties` text: Latin-1 bytes with `\uXXXX` escapes.
fn decode_properties(bytes: &[u8]) -> String {
    let latin: String = bytes.iter().map(|&b| b as char).collect();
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
fn load_state_icons(contents: &Path, gui: &Path) -> HashMap<String, u32> {
    let Ok(entries) = zip_entries(gui) else { return HashMap::new() };
    let with_icon: std::collections::HashSet<u32> = entries
        .iter()
        .filter_map(|e| e.name.strip_prefix("icons/states/")?.strip_suffix(".tga")?.parse().ok())
        .collect();
    let mut map = HashMap::new();
    for lang in ["es", "fr", "en", "pt"] {
        let jar = contents.join("i18n").join(format!("i18n_{lang}.jar"));
        let Ok(entries) = zip_entries(&jar) else { continue };
        let file = format!("texts_{lang}.properties");
        let Some(entry) = entries.iter().find(|e| e.name == file) else { continue };
        let Ok(bytes) = read_entry(&jar, entry) else { continue };
        for (name, id) in state_names(&decode_properties(&bytes), &with_icon) {
            map.entry(name).or_insert(id);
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
        8 => miniz_oxide::inflate::decompress_to_vec(&data).map_err(|_| bad()),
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
