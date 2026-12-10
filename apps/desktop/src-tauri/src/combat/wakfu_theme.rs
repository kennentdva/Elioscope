//! Wakfu interface themes installed on this PC (`<install>/themes/<folder>/theme/colors/colors.xml`).
//!
//! A theme is only colours and images. Elioscope reads a few named colours so the app can look like
//! the player's own game; it never copies or ships the theme's files.

use regex::Regex;
use serde_json::{json, Map, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

static COLOR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r##"<color\s+id="([A-Za-z0-9_]+)"\s+color="#([0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?)"\s*/?>"##).expect("valid regex")
});
static NAME: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"<name>\s*([^<]{1,80}?)\s*</name>").expect("valid regex"));

/// The colours the web uses; the rest of the 200 ids style parts of the game Elioscope does not have.
const WANTED: &[&str] = &[
    "windowBackgroundColor",
    "evenCellColor",
    "oddCellColor",
    "mouseOverCellColor",
    "selectedCellColor",
    "pressedLightColor",
    "wakfuColor",
    "questObjectiveColor",
    "yellowScoreColor",
    "descriptionPopupColor",
    "HPColor",
    "protectorColor",
];

#[derive(Debug, Clone, PartialEq)]
pub struct InstalledTheme {
    /// Folder name, stable between runs.
    pub id: String,
    pub name: String,
    pub colors: Vec<(String, String)>,
}

impl InstalledTheme {
    pub fn to_json(&self) -> Value {
        let mut colors = Map::new();
        for (id, hex) in &self.colors {
            colors.insert(id.clone(), Value::String(hex.clone()));
        }
        json!({ "id": self.id, "name": self.name, "colors": colors })
    }
}

/// First value of each wanted id (themes repeat some ids; the game keeps the first).
pub fn parse_colors(xml: &str) -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = Vec::new();
    for cap in COLOR.captures_iter(xml) {
        let id = &cap[1];
        if WANTED.contains(&id) && !out.iter().any(|(known, _)| known == id) {
            out.push((id.to_string(), format!("#{}", cap[2].to_ascii_lowercase())));
        }
    }
    out
}

fn read_theme(folder: &Path) -> Option<InstalledTheme> {
    let colors_file = folder.join("theme").join("colors").join("colors.xml");
    // Guard against odd files: a colours file is a few KB.
    if fs::metadata(&colors_file).ok()?.len() > 512 * 1024 {
        return None;
    }
    let colors = parse_colors(&fs::read_to_string(&colors_file).ok()?);
    if colors.is_empty() {
        return None;
    }
    let id = folder.file_name()?.to_string_lossy().to_string();
    let theme_xml = folder.join("theme.xml");
    let name = fs::metadata(&theme_xml)
        .ok()
        .filter(|m| m.len() <= 64 * 1024)
        .and_then(|_| fs::read_to_string(&theme_xml).ok())
        .and_then(|xml| NAME.captures(&xml).map(|c| c[1].trim_matches(|ch| ch == '[' || ch == ']').to_string()))
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| id.trim_start_matches("theme_").replace('_', " "));
    Some(InstalledTheme { id, name, colors })
}

/// Themes in every Wakfu install folder given, without repeating a folder name.
pub fn installed_themes(installs: &[PathBuf]) -> Vec<InstalledTheme> {
    let mut out: Vec<InstalledTheme> = Vec::new();
    for install in installs {
        let Ok(entries) = fs::read_dir(install.join("themes")) else {
            continue;
        };
        let mut folders: Vec<PathBuf> = entries.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
        folders.sort();
        for folder in folders.into_iter().take(20) {
            if let Some(theme) = read_theme(&folder) {
                if !out.iter().any(|known| known.id == theme.id) {
                    out.push(theme);
                }
            }
        }
    }
    out
}

/// The installed Wakfu themes, so the app can take the player's colours.
#[tauri::command]
pub fn wakfu_themes() -> Vec<Value> {
    let roots = crate::combat::log_reader::CandidateRoots::from_env();
    installed_themes(&crate::combat::log_reader::wakfu_install_dirs(&roots))
        .iter()
        .map(InstalledTheme::to_json)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_wanted_colours_once_each_and_the_theme_name() {
        let root = crate::combat::source::tests::scratch("theme");
        let folder = root.join("themes").join("theme_Prueba_Noche");
        fs::create_dir_all(folder.join("theme/colors")).unwrap();
        fs::write(
            folder.join("theme/colors/colors.xml"),
            r##"<colors>
  <color id="windowBackgroundColor" color="#1D2026" />
  <color id="wakfuColor" color="#47dbd3" />
  <color id="windowBackgroundColor" color="#ffffff" />
  <color id="scroolfleshcolor" color="#e83aee" />
  <color id="questObjectiveColor" color="#ffe186aa"/>
</colors>"##,
        )
        .unwrap();
        fs::write(folder.join("theme.xml"), "<theme><name>[Noche]</name></theme>").unwrap();
        // A folder without colours is not a theme.
        fs::create_dir_all(root.join("themes").join("vacio")).unwrap();

        let themes = installed_themes(&[root.clone(), root.clone()]);
        assert_eq!(themes.len(), 1, "same folder twice counts once");
        let theme = &themes[0];
        assert_eq!(theme.id, "theme_Prueba_Noche");
        assert_eq!(theme.name, "Noche");
        assert_eq!(
            theme.colors,
            vec![
                ("windowBackgroundColor".to_string(), "#1d2026".to_string()),
                ("wakfuColor".to_string(), "#47dbd3".to_string()),
                ("questObjectiveColor".to_string(), "#ffe186aa".to_string()),
            ],
            "first value wins, unknown ids are skipped"
        );
        assert_eq!(theme.to_json()["colors"]["wakfuColor"], "#47dbd3");
    }
}
