//! Multilingual Wakfu log normalizer (ES / EN / FR).
//! Adapted from TakTik (MIT, Copyright (c) 2026 Utruna) with Elioscope enhancements:
//! preserves the user's native spell/item display names (ES/EN/FR) while normalizing
//! log phrasing and element/effect tags into a single canonical internal form.

use regex::{Captures, Regex};
use std::borrow::Cow;
use std::sync::LazyLock;

const NUM: &str = r"([0-9][0-9.,\s]*?)";

struct Lang {
    fight_channel: &'static str,
    game_channel: &'static str,
    cast: Regex,
    hp: Regex,
    armor: Regex,
    xp: Regex,
    turn_end: Regex,
    misses_turn: Regex,
    summons_named: Regex,
    summons: Regex,
    ko: Regex,
    fight_over: Regex,
    picked_up: Regex,
    used_item: Regex,
    lost_item: Regex,
    party_join: Regex,
    party_left: Regex,
    logout: Regex,
    devotion: Regex,
    kamas: Regex,
    kamas_lost: Regex,
    challenge_ok: Regex,
    challenge_fail: Regex,
    /// Breaking items into Polvo / Esquirlas.
    destroyed: Regex,
    /// Items that wait for room in the bag.
    waiting: Regex,
    /// "X gained a level (total: N)".
    level_total: Regex,
    tags: &'static [(&'static str, &'static str)],
}

fn re(pattern: &str) -> Regex {
    Regex::new(&format!("(?i){pattern}")).expect("valid regex")
}

const EN_TAGS: &[(&str, &str)] = &[
    ("Water", "Eau"),
    ("Fire", "Feu"),
    ("Earth", "Terre"),
    ("Air", "Air"),
    ("Neutral", "Neutre"),
    ("Light", "Lumière"),
    ("Stasis", "Stasis"),
    ("Block!", "Parade !"),
    ("Critical", "Critiques"),
    ("Health Steal", "Vol de vie"),
];

const ES_TAGS: &[(&str, &str)] = &[
    ("Agua", "Eau"),
    ("Fuego", "Feu"),
    ("Tierra", "Terre"),
    ("Aire", "Air"),
    ("Neutral", "Neutre"),
    ("Neutro", "Neutre"),
    ("Luz", "Lumière"),
    ("Stasis", "Stasis"),
    ("¡Anticipación!", "Parade !"),
    ("Anticipación!", "Parade !"),
    ("Crítico", "Critiques"),
    ("Críticos", "Critiques"),
    ("Robo de vida", "Vol de vie"),
];

static LANGS: LazyLock<[Lang; 2]> = LazyLock::new(|| {
    [
        Lang {
            fight_channel: "Fight Log",
            game_channel: "Game Log",
            cast: re(r"^(.+?)\s+casts\s+(.+?)\.\s*(.*)$"),
            hp: re(&format!(r"^(.+?):\s+([+-]){NUM}\s+HP\b(.*)$")),
            armor: re(&format!(r"^(.+?):\s+{NUM}\s+Armor\b(.*)$")),
            xp: re(&format!(r"^(.+?)\s*:\s*\+{NUM}\s+XP\s+points\b(.*)$")),
            turn_end: re(r"^([0-9]+)\s+seconds?\s+(?:carried\s+over|returned)\s+(?:to|for)\s+the\s+next\s+turn\.?$"),
            misses_turn: re(r"^([^:]+):\s+Misses\s+a\s+turn"),
            summons_named: re(r"^(.+?):\s+Summons\s+a\(n\)\s+(.+?)\s*$"),
            summons: re(r"^(.+?):\s+Summons\b(.*)$"),
            ko: re(r"^(.+?)\s+is\s+KO!?\s*$"),
            fight_over: re(r"^The\s+fight\s+is\s+over\b"),
            picked_up: re(&format!(r"^You\s+have\s+picked\s+up\s+{NUM}\s*x\s+(.+?)\s*\.?$")),
            used_item: re(r"^You\s+(?:have\s+)?(?:just\s+)?used\s*:?\s+(.+?)\s*\.?$"),
            lost_item: re(&format!(r"^You\s+(?:have\s+)?lost\s+{NUM}\s*x\s+(.+?)\s*\.?$")),
            party_join: re(r"^(.+?)\s+(?:has\s+)?joined\s+(?:the|your)\s+group\.?$"),
            party_left: re(r"^You\s+(?:are\s+no\s+longer\s+(?:part\s+of|in)\s+a\s+group|(?:have\s+)?left\s+the\s+group)\.?$"),
            logout: re(r"^(.+?)\s+\([^()]+\)\s+(?:has\s+)?(?:just\s+)?left\s+our\s+world\.?$"),
            devotion: re(&format!(r"^\+{NUM}\s+(?:citizenship\s+(?:points?|pts\.?)|(?:points?|pts\.?)\s+of\s+citizenship)\s*\(Devotion\)\.?$")),
            kamas: re(&format!(r"^You've\s+earned\s+{NUM}\s+kamas?\b")),
            kamas_lost: re(&format!(r"^You(?:'ve|\s+have)?\s+lost\s+{NUM}\s+kamas?\.?$")),
            challenge_ok: re(r"^Challenge\s+(.+?)\s+completed\b"),
            challenge_fail: re(r"^Challenge\s+(.+?)\s+failed\b"),
            destroyed: re(&format!(r"^You\s+(?:have\s+)?destroyed\s+{NUM}\s+items?\s+and\s+(?:have\s+)?(?:obtained|received|got)\s+{NUM}\s+resources?")),
            waiting: re(&format!(r"^You\s+have\s+{NUM}\s+new\s+items?\s+(?:waiting|pending)\s*:\s*(.+?)\.?$")),
            level_total: re(&format!(r"^(.+?)\s+(?:has\s+)?gained\s+a\s+level,?\s*\(total\s*:\s*{NUM}\)")),
            tags: EN_TAGS,
        },
        Lang {
            fight_channel: "Información (combate)",
            game_channel: "Información (juego)",
            cast: re(r"^(.+?)\s+lanza\s+el\s+hechizo\s+(.+?)\.\s*(.*)$"),
            hp: re(&format!(r"^(.+?):\s+([+-]){NUM}\s+PdV\b(.*)$")),
            armor: re(&format!(r"^(.+?):\s+{NUM}\s+armadura\b(.*)$")),
            xp: re(&format!(r"^(.+?)\s*:\s*\+{NUM}\s+puntos\s+de\s+XP\b(.*)$")),
            turn_end: re(r"^([0-9]+)\s+segundos?\s+devueltos?\s+para\s+el\s+siguiente\s+turno\.?$"),
            misses_turn: re(r"^([^:]+):\s+Pasa\s+su\s+turno"),
            summons_named: re(r"^(.+?):\s+Invoca\s+un\(a\)\s+(.+?)\s*$"),
            summons: re(r"^(.+?):\s+Invoca\b(.*)$"),
            ko: re(r"^¡?(.+?)\s+está\s+fuera\s+de\s+combate!?\s*$"),
            fight_over: re(r"^Combate\s+terminado\b"),
            picked_up: re(&format!(r"^Has\s+recogido\s+{NUM}\s*x\s+(.+?)\s*\.?$")),
            used_item: re(r"^Acabas\s+de\s+utilizar\s*:\s*(.+?)\s*\.?$"),
            lost_item: re(&format!(r"^Has\s+perdido\s+{NUM}\s*x\s+(.+?)\s*\.?$")),
            party_join: re(r"^(.+?)\s+se\s+ha\s+unido\s+al\s+grupo\.?$"),
            party_left: re(r"^Ya\s+no\s+formas\s+parte\s+de\s+un\s+grupo\.?$"),
            logout: re(r"^(.+?)\s+\([^()]+\)\s+acaba\s+de\s+salir\s+de\s+nuestro\s+mundo\.?$"),
            devotion: re(&format!(r"^\+{NUM}\s+(?:pts\.?|puntos?)\s+de\s+ciudadanía\s*\(Devoción\)\.?$")),
            kamas: re(&format!(r"^Has\s+ganado\s+{NUM}\s+kamas?\b")),
            kamas_lost: re(&format!(r"^Has\s+perdido\s+{NUM}\s+kamas?\.?$")),
            challenge_ok: re(r"^Se\s+ha\s+superado\s+el\s+reto\s+(.+?)\.?\s*$"),
            challenge_fail: re(r"^No\s+se\s+ha\s+superado\s+el\s+reto\s+(.+?)\.?\s*$"),
            destroyed: re(&format!(r"^Has\s+destruido\s+{NUM}\s+objetos?\s+y\s+has\s+conseguido\s+{NUM}\s+recursos?")),
            waiting: re(&format!(r"^Tienes\s+{NUM}\s+nuevos?\s+objetos?\s+en\s+espera\s*:\s*(.+?)\.?$")),
            level_total: re(&format!(r"^(.+?)\s+ha\s+ganado\s+un\s+nivel,?\s*\(total\s*:\s*{NUM}\)")),
            tags: ES_TAGS,
        },
    ]
});

static PARENTHESES: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\(([^()]*)\)").expect("valid regex"));

/// Normalizes ES and EN game log lines into canonical FR-channel structure
/// while keeping native spell and item names intact for display.
pub fn normalize_line<'a>(line: &'a str) -> Cow<'a, str> {
    if !line.contains(" Log] ") && !line.contains("[Información (") {
        return Cow::Borrowed(line);
    }
    for lang in LANGS.iter() {
        for (channel, is_fight) in [(lang.fight_channel, true), (lang.game_channel, false)] {
            let tag = format!("[{channel}] ");
            let Some(at) = line.find(&tag) else {
                continue;
            };
            let (before, body) = (&line[..at], line[at + tag.len()..].trim_end());
            let translated = if is_fight {
                fight_line(lang, body)
            } else {
                game_line(lang, body)
            };
            let canonical_channel = if is_fight {
                "Information (combat)"
            } else {
                "Information (jeu)"
            };
            let body = translated.unwrap_or_else(|| body.to_string());
            return Cow::Owned(format!("{before}[{canonical_channel}] {body}"));
        }
    }
    Cow::Borrowed(line)
}

fn fight_line(lang: &Lang, body: &str) -> Option<String> {
    if let Some(c) = lang.summons_named.captures(body) {
        return Some(format!("{}: Invoque un(e) {}", &c[1], &c[2]));
    }
    if let Some(c) = lang.summons.captures(body) {
        return Some(format!("{}: Invoque{}", &c[1], &c[2]));
    }
    if let Some(c) = lang.misses_turn.captures(body) {
        return Some(format!("{}: Passe son tour", &c[1]));
    }
    if let Some(c) = lang.cast.captures(body) {
        let tags = normalize_tags(lang, &c[3]);
        let spell = c[2].trim();
        return Some(format!(
            "{} lance le sort {spell}{}{tags}",
            &c[1],
            if tags.is_empty() { "" } else { " " }
        ));
    }
    if let Some(c) = lang.hp.captures(body) {
        return Some(format!(
            "{}: {}{} PV{}",
            &c[1],
            &c[2],
            amount(&c[3]),
            normalize_tags(lang, &c[4])
        ));
    }
    if let Some(c) = lang.armor.captures(body) {
        return Some(format!(
            "{}: {} Armure{}",
            &c[1],
            amount(&c[2]),
            normalize_tags(lang, &c[3])
        ));
    }
    if let Some(c) = lang.xp.captures(body) {
        return Some(format!("{} : +{} points d'XP{}", &c[1], amount(&c[2]), &c[3]));
    }
    if let Some(c) = lang.turn_end.captures(body) {
        return Some(format!("{} secondes reportées pour le tour suivant.", &c[1]));
    }
    if let Some(c) = lang.ko.captures(body) {
        return Some(format!("{} est hors-combat !", c[1].trim()));
    }
    if lang.fight_over.is_match(body) {
        return Some(
            "Combat terminé, cliquez ici pour rouvrir l'écran de fin de combat.".into(),
        );
    }
    None
}

fn game_line(lang: &Lang, body: &str) -> Option<String> {
    if let Some(c) = lang.devotion.captures(body) {
        return Some(format!("+{} pts de citoyenneté (Dévotion).", amount(&c[1])));
    }
    if let Some(c) = lang.party_join.captures(body) {
        return Some(format!("{} a rejoint le groupe.", c[1].trim()));
    }
    if lang.party_left.is_match(body) {
        return Some("Vous ne faites plus partie d'un groupe.".into());
    }
    if let Some(c) = lang.logout.captures(body) {
        return Some(format!("{} vient de quitter notre monde.", c[1].trim()));
    }
    if let Some(c) = lang.used_item.captures(body) {
        return Some(format!("Vous venez d'utiliser : {}", c[1].trim()));
    }
    if let Some(c) = lang.lost_item.captures(body) {
        return Some(format!("Vous avez perdu {}x {} .", amount(&c[1]), c[2].trim()));
    }
    if let Some(c) = lang.picked_up.captures(body) {
        let item = c[2].trim();
        return Some(format!("Vous avez ramassé {}x {item} .", amount(&c[1])));
    }
    if let Some(c) = lang.kamas.captures(body) {
        return Some(format!("Vous avez gagné {} kamas.", amount(&c[1])));
    }
    if let Some(c) = lang.kamas_lost.captures(body) {
        return Some(format!("Vous avez perdu {} kamas.", amount(&c[1])));
    }
    // Job XP comes on the game channel with the same shape as a fighter's XP.
    if let Some(c) = lang.xp.captures(body) {
        return Some(format!("{} : +{} points d'XP{}", &c[1], amount(&c[2]), &c[3]));
    }
    if let Some(c) = lang.destroyed.captures(body) {
        return Some(format!("Vous avez détruit {} objets et obtenu {} ressources.", amount(&c[1]), amount(&c[2])));
    }
    if let Some(c) = lang.waiting.captures(body) {
        return Some(format!("Vous avez {} nouveaux objets en attente : {}.", amount(&c[1]), c[2].trim()));
    }
    if let Some(c) = lang.level_total.captures(body) {
        return Some(format!("{} a gagné un niveau (total : {})", c[1].trim(), amount(&c[2])));
    }
    if let Some(c) = lang.challenge_ok.captures(body) {
        return Some(format!("Challenge réussi : {}", c[1].trim()));
    }
    if let Some(c) = lang.challenge_fail.captures(body) {
        return Some(format!("Challenge échoué : {}", c[1].trim()));
    }
    None
}

fn amount(text: &str) -> String {
    text.chars().filter(char::is_ascii_digit).collect()
}

fn normalize_tags(lang: &Lang, text: &str) -> String {
    let translate = |word: &str| {
        lang.tags
            .iter()
            .find(|(other, _)| other.eq_ignore_ascii_case(word.trim()))
            .map(|(_, fr)| *fr)
    };
    PARENTHESES
        .replace_all(text, |c: &Captures| {
            let inner = &c[1];
            match inner.split_once(" - ") {
                Some((word, rest)) => match translate(word) {
                    Some(fr) => format!("({fr} - {})", translate(rest).unwrap_or(rest)),
                    None => c[0].to_string(),
                },
                None => translate(inner).map_or_else(|| c[0].to_string(), |fr| format!("({fr})")),
            }
        })
        .into_owned()
}

#[cfg(test)]
mod tests {
    use super::normalize_line;

    #[test]
    fn normalizes_spanish_combat_and_game_lines() {
        assert_eq!(
            normalize_line("INFO 15:00:00,100 - [Información (combate)] Kensra lanza el hechizo Ataque Letal. (Crítico)"),
            "INFO 15:00:00,100 - [Information (combat)] Kensra lance le sort Ataque Letal (Critiques)"
        );
        assert_eq!(
            normalize_line("INFO 15:00:00,200 - [Información (combate)] Saco de Papas: -8.946 PdV (Luz) (Hemofilia)"),
            "INFO 15:00:00,200 - [Information (combat)] Saco de Papas: -8946 PV (Lumière) (Hemofilia)"
        );
        assert_eq!(
            normalize_line("INFO 15:00:01,000 - [Información (juego)] No se ha superado el reto Tsunami."),
            "INFO 15:00:01,000 - [Information (jeu)] Challenge échoué : Tsunami"
        );
        assert_eq!(
            normalize_line("INFO 15:00:02,000 - [Información (juego)] Has recogido 3x Pluma de Kokoko."),
            "INFO 15:00:02,000 - [Information (jeu)] Vous avez ramassé 3x Pluma de Kokoko ."
        );
    }

    #[test]
    fn normalizes_english_combat_lines() {
        assert_eq!(
            normalize_line("INFO 15:00:00,100 - [Fight Log] Hero casts Fireball. (Critical)"),
            "INFO 15:00:00,100 - [Information (combat)] Hero lance le sort Fireball (Critiques)"
        );
        assert_eq!(
            normalize_line("INFO 15:00:00,200 - [Fight Log] Gobball: -1,477 HP (Light) (Block!)"),
            "INFO 15:00:00,200 - [Information (combat)] Gobball: -1477 PV (Lumière) (Parade !)"
        );
    }
}
