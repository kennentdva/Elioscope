//! Reads the enemy card Wakfu shows at the top left after clicking a fighter.
//!
//! The game window is captured from outside with `PrintWindow` and read with the
//! Windows OCR, like the market reader. Nothing is injected into Wakfu and nothing
//! is sent anywhere. The log has no HP, resistances or AP/MP; only the screen does.
//!
//! Resistance percentages come from the flat value in parentheses with the game's
//! formula `1 - 0.8^(flat / 100)`: the OCR reads `%` badly, the flat number well.

use serde::Serialize;
use serde_json::Value;

const ELEMENTS: [&str; 4] = ["fire", "water", "earth", "air"];

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Resistance {
    pub element: &'static str,
    pub flat: i64,
    pub percent: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnemyCard {
    pub name: String,
    pub level: u32,
    pub hp: Option<u64>,
    pub hp_max: Option<u64>,
    pub ap: Option<(u32, u32)>,
    pub mp: Option<(u32, u32)>,
    pub wp: Option<(u32, u32)>,
    pub mastery: Vec<Option<i64>>,
    pub resistances: Vec<Resistance>,
    /// Elements with the lowest resistance, when they differ from the rest.
    pub weakest: Vec<&'static str>,
}

/// Digits of a number written with `.`, `,` or spaces between thousands.
fn number(text: &str) -> Option<i64> {
    let negative = text.trim_start().starts_with('-');
    let digits: String = text.chars().filter(char::is_ascii_digit).collect();
    let value: i64 = digits.parse().ok()?;
    Some(if negative { -value } else { value })
}

/// `984.256 / 1.000.000`, `12/12`, `12 12` → (current, max).
fn pair(text: &str) -> Option<(i64, i64)> {
    let text = text.trim();
    if let Some((a, b)) = text.split_once('/') {
        return Some((number(a)?, number(b)?));
    }
    let parts: Vec<&str> = text.split_whitespace().collect();
    match parts.as_slice() {
        [a, b] => Some((number(a)?, number(b)?)),
        [one] => slash_read_as_one(one),
        _ => None,
    }
}

/// The OCR sometimes reads `6/6` as `616` or `12/12` as `12112`: equal halves
/// around a `1` (or `l`, `I`, `|`) are a current/max pair.
fn slash_read_as_one(text: &str) -> Option<(i64, i64)> {
    let chars: Vec<char> = text.chars().collect();
    if chars.len() < 3 || chars.len() % 2 == 0 {
        return None;
    }
    let mid = chars.len() / 2;
    let (a, b): (String, String) = (chars[..mid].iter().collect(), chars[mid + 1..].iter().collect());
    if !matches!(chars[mid], '1' | 'l' | 'I' | '|') || a != b || !a.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let value = a.parse().ok()?;
    Some((value, value))
}

fn small_pair(text: &str) -> Option<(u32, u32)> {
    let (a, b) = pair(text)?;
    Some((u32::try_from(a).ok()?, u32::try_from(b).ok()?))
}

/// `0% (0)`, `00/0 (0)`, `25% (130)` → flat resistance from the parentheses.
fn resistance_flat(text: &str) -> Option<i64> {
    let open = text.rfind('(')?;
    let close = text[open..].find(')').map_or(text.len(), |i| open + i);
    number(&text[open + 1..close])
}

pub fn resistance_percent(flat: i64) -> i64 {
    ((1.0 - 0.8_f64.powf(flat as f64 / 100.0)) * 100.0).round() as i64
}

pub fn parse_card(raw: &Value) -> Option<EnemyCard> {
    let name = raw["name"].as_str()?.trim().to_string();
    if name.is_empty() {
        return None;
    }
    let text = |key: &str| raw[key].as_str().unwrap_or_default().to_string();
    let hp = pair(&text("hp"));
    let list = |key: &str| -> Vec<String> {
        raw[key]
            .as_array()
            .map(|a| a.iter().map(|v| v.as_str().unwrap_or_default().to_string()).collect())
            .unwrap_or_default()
    };
    let resistances: Vec<Resistance> = list("resist")
        .iter()
        .zip(ELEMENTS)
        .filter_map(|(t, element)| {
            let flat = resistance_flat(t)?;
            Some(Resistance { element, flat, percent: resistance_percent(flat) })
        })
        .collect();
    let weakest = match resistances.iter().map(|r| r.percent).min() {
        Some(low) if resistances.len() == 4 && resistances.iter().any(|r| r.percent != low) => resistances
            .iter()
            .filter(|r| r.percent == low)
            .map(|r| r.element)
            .collect(),
        _ => Vec::new(),
    };
    Some(EnemyCard {
        name,
        level: raw["level"].as_u64().unwrap_or(0) as u32,
        hp: hp.and_then(|(c, _)| u64::try_from(c).ok()),
        hp_max: hp.and_then(|(_, m)| u64::try_from(m).ok()),
        ap: small_pair(&text("ap")),
        mp: small_pair(&text("mp")),
        wp: small_pair(&text("wp")),
        mastery: list("mastery").iter().map(|t| number(t)).collect(),
        resistances,
        weakest,
    })
}

#[cfg(windows)]
pub async fn read_enemy_card() -> Result<EnemyCard, String> {
    use std::{os::windows::process::CommandExt, process::Command, time::Duration};
    let system = std::env::var_os("SystemRoot").ok_or("Windows no está disponible.")?;
    let executable =
        std::path::PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let script = concat!(
        include_str!("../market-ocr.ps1"),
        "\n",
        include_str!("card-ocr.ps1"),
        "\ntry { try { $image = Get-MarketBitmap } catch { $m = $_.Exception.GetBaseException().Message; if ($m -match 'varios') { throw $m } else { throw 'No encuentro la ventana de Wakfu. Ábrela y haz clic en un enemigo para ver su tarjeta.' } }; try { Read-EnemyCard $image } finally { $image.Dispose() } } catch { [Console]::Error.WriteLine($_.Exception.GetBaseException().Message); exit 1 }"
    );
    let mut command = Command::new(executable);
    command
        .creation_flags(0x0800_0000)
        .args(["-NoProfile", "-NonInteractive", "-Command", script]);
    let output = tokio::time::timeout(
        Duration::from_secs(25),
        tokio::process::Command::from(command).kill_on_drop(true).output(),
    )
    .await
    .map_err(|_| "La lectura de la tarjeta tardó demasiado.".to_string())?
    .map_err(|_| "No se pudo iniciar el lector de Windows.".to_string())?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().chars().take(300).collect());
    }
    let raw: Value = serde_json::from_slice(&output.stdout)
        .map_err(|_| "El lector de la tarjeta devolvió datos no válidos.".to_string())?;
    parse_card(&raw).ok_or_else(|| "No pude leer el nombre del luchador en la tarjeta.".to_string())
}

/// The dungeon badge at the top right of Wakfu: a tower, with the stasis in a diamond.
/// Only the screen shows it; the log never says where a fight happens.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DungeonBadge {
    pub in_dungeon: bool,
    pub stasis: Option<u8>,
}

pub fn parse_badge(raw: &Value) -> Option<DungeonBadge> {
    let in_dungeon = raw.get("inDungeon")?.as_bool()?;
    let stasis = raw
        .get("stasis")
        .and_then(Value::as_u64)
        .filter(|s| (1..=10).contains(s))
        .map(|s| s as u8);
    Some(DungeonBadge { in_dungeon, stasis: stasis.filter(|_| in_dungeon) })
}

#[cfg(windows)]
pub async fn read_dungeon_badge() -> Result<DungeonBadge, String> {
    use std::{os::windows::process::CommandExt, process::Command, time::Duration};
    let system = std::env::var_os("SystemRoot").ok_or("Windows no está disponible.")?;
    let executable =
        std::path::PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let script = concat!(
        include_str!("../market-ocr.ps1"),
        "
",
        include_str!("dungeon-ocr.ps1"),
        "
try { $image = Get-MarketBitmap; try { Read-DungeonBadge $image } finally { $image.Dispose() } } catch { [Console]::Error.WriteLine($_.Exception.GetBaseException().Message); exit 1 }"
    );
    let mut command = Command::new(executable);
    command
        .creation_flags(0x0800_0000)
        .args(["-NoProfile", "-NonInteractive", "-Command", script]);
    let output = tokio::time::timeout(
        Duration::from_secs(20),
        tokio::process::Command::from(command).kill_on_drop(true).output(),
    )
    .await
    .map_err(|_| "timeout".to_string())?
    .map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().chars().take(200).collect());
    }
    let raw: Value = serde_json::from_slice(&output.stdout).map_err(|e| e.to_string())?;
    parse_badge(&raw).ok_or_else(|| "badge".to_string())
}

#[cfg(not(windows))]
pub async fn read_dungeon_badge() -> Result<DungeonBadge, String> {
    Err("solo Windows".to_string())
}

#[cfg(not(windows))]
pub async fn read_enemy_card() -> Result<EnemyCard, String> {
    Err("La lectura de la tarjeta solo está disponible en Windows.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn badge_keeps_the_stasis_only_inside_a_dungeon() {
        let inside = parse_badge(&json!({"inDungeon": true, "stasis": 5})).unwrap();
        assert_eq!(inside, DungeonBadge { in_dungeon: true, stasis: Some(5) });
        let unreadable = parse_badge(&json!({"inDungeon": true, "stasis": null})).unwrap();
        assert_eq!(unreadable.stasis, None);
        let outside = parse_badge(&json!({"inDungeon": false, "stasis": 4})).unwrap();
        assert_eq!(outside, DungeonBadge { in_dungeon: false, stasis: None });
        assert_eq!(parse_badge(&json!({"inDungeon": true, "stasis": 42})).unwrap().stasis, None);
        assert!(parse_badge(&json!({})).is_none());
    }

    /// OCR output of the training dummy card (1920×1080, 2026-12-06).
    #[test]
    fn parses_the_real_training_dummy_card() {
        let raw = json!({"name":"Saco de Papas","level":1,"hp":"984.256 / 1.000.000","ap":"12 12","mp":"6/6","wp":"6/6","mastery":["500","500","500","500"],"resist":["00/0 (0)","00/0 (0)","00/0 (0)","00/0 (0)"],"scale":1});
        let card = parse_card(&raw).unwrap();
        assert_eq!(card.name, "Saco de Papas");
        assert_eq!((card.hp, card.hp_max), (Some(984_256), Some(1_000_000)));
        assert_eq!(card.ap, Some((12, 12)));
        assert_eq!(card.mp, Some((6, 6)));
        assert_eq!(card.mastery, vec![Some(500); 4]);
        assert_eq!(card.resistances.len(), 4);
        assert!(card.resistances.iter().all(|r| r.flat == 0 && r.percent == 0));
        assert!(card.weakest.is_empty(), "all equal: no weak element");
    }

    #[test]
    fn finds_the_weakest_element_from_flat_resistances() {
        let raw = json!({"name":"Wabbit","level":30,"hp":"1.200/ 1.200","resist":["25% (130)","00/0 (0)","-10% (-50)","20% (100)"]});
        let card = parse_card(&raw).unwrap();
        let percents: Vec<i64> = card.resistances.iter().map(|r| r.percent).collect();
        assert_eq!(percents, vec![25, 0, -12, 20]);
        assert_eq!(card.weakest, vec!["earth"]);
    }

    #[test]
    fn a_slash_read_as_one_still_gives_the_pair() {
        assert_eq!(pair("616"), Some((6, 6)));
        assert_eq!(pair("12112"), Some((12, 12)));
        assert_eq!(pair("8l8"), Some((8, 8)));
        assert_eq!(pair("500"), None);
    }

    #[test]
    fn a_card_without_a_name_is_not_a_card() {
        assert!(parse_card(&json!({"name":"  ","level":1})).is_none());
    }
}
