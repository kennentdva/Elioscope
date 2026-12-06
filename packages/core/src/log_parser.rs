//! Passive parsing for one trusted local Wakfu log stream.
//! Multilingual combat/reward sentence formats adapted from TakTik (MIT).
//! Copyright (c) 2026 Utruna. See THIRD_PARTY_NOTICES.md.

use serde::Serialize;
use std::{collections::HashMap, str::Utf8Error};

const MAX_LINE_BYTES: usize = 4096;
const MAX_EFFECTS: usize = 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    Es,
    En,
    Fr,
    Pt,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Element {
    Fire,
    Water,
    Earth,
    Air,
    Light,
    Stasis,
    Neutral,
    Chromatic,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case", tag = "kind")]
pub enum EventKind {
    CombatEnded,
    RoundStarted {
        round: u32,
    },
    SpellCast {
        caster: String,
        spell: String,
        critical: bool,
    },
    Summon {
        summoner: String,
        summon: Option<String>,
    },
    HealingReceived {
        target: String,
        amount: u32,
        #[serde(default)]
        lifesteal: bool,
    },
    ArmorRecorded {
        target: String,
        amount: u32,
    },
    ExperienceGained {
        target: String,
        amount: u64,
    },
    TurnTimeCarried {
        seconds: u32,
    },
    TurnSkipped {
        target: String,
    },
    LootPicked {
        item: String,
        quantity: u32,
    },
    KamasWon {
        amount: u64,
    },
    StateApplied {
        source: Option<String>,
        target: String,
        effect: String,
    },
    StateRemoved {
        target: String,
        effect: String,
    },
    EffectPlaced {
        source: String,
        effect: String,
    },
    Damage {
        source: Option<String>,
        target: String,
        amount: u32,
        element: Option<Element>,
        effect: Option<String>,
        #[serde(default)]
        blocked: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        tag: Option<String>,
    },
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct LogEvent {
    pub language: Language,
    pub timestamp_ms: u64,
    #[serde(flatten)]
    pub event: EventKind,
}

#[derive(Debug, PartialEq, Eq)]
pub enum LocalCommand {
    Hide,
    Show,
    Reset,
    Boss(String),
    Craft(String),
}

/// Parse input from a local UI, never from an unauthenticated chat sender.
pub fn parse_local_command(input: &str) -> Option<LocalCommand> {
    match input {
        "!hide" => Some(LocalCommand::Hide),
        "!show" => Some(LocalCommand::Show),
        "!reset" => Some(LocalCommand::Reset),
        _ => {
            let (command, argument) = input.split_once(' ')?;
            let argument = label(argument)?.to_owned();
            match command {
                "!jefe" => Some(LocalCommand::Boss(argument)),
                "!craft" => Some(LocalCommand::Craft(argument)),
                _ => None,
            }
        }
    }
}

#[derive(Default)]
pub struct LogParser {
    states: HashMap<(String, String), String>,
    placed: HashMap<String, Option<String>>,
}

impl LogParser {
    /// Clear combat state when a stream starts, rotates or ends the encounter.
    pub fn reset(&mut self) {
        self.states.clear();
        self.placed.clear();
    }

    pub fn parse_bytes(&mut self, line: &[u8]) -> Result<Option<LogEvent>, Utf8Error> {
        Ok(self.parse_line(std::str::from_utf8(line)?))
    }

    pub fn parse_line(&mut self, line: &str) -> Option<LogEvent> {
        let (timestamp_ms, channel, body) = log_record(line)?;
        if let Some((language, event)) = game_reward_event(channel, body) {
            return Some(LogEvent {
                language,
                timestamp_ms,
                event,
            });
        }
        let language = match channel {
            "Información (combate)" => Language::Es,
            "Informação (combate)" => Language::Pt,
            "Information (combat)" if is_french(body) => Language::Fr,
            "Information (combat)" | "Fight Log" => Language::En,
            _ => return None,
        };
        let event = if combat_ended(body, language) {
            self.reset();
            EventKind::CombatEnded
        } else if let Some(round) = round_number(body, language) {
            if round == 1 {
                self.reset();
            }
            EventKind::RoundStarted { round }
        } else if let Some(event) = spell_cast(body, language) {
            event
        } else if let Some(event) = summon_event(body, language) {
            event
        } else if let Some(event) = combat_support_or_turn_message(body, language) {
            event
        } else if let Some(event) = self.state_event(body, language) {
            event
        } else if let Some(event) = self.effect_placed(body, language) {
            event
        } else {
            self.damage(body, language)?
        };
        Some(LogEvent {
            language,
            timestamp_ms,
            event,
        })
    }

    fn state_event(&mut self, body: &str, language: Language) -> Option<EventKind> {
        let (applied, removed) = match language {
            Language::Es => (
                &[" se encuentra bajo el estado ", " entra en el estado "][..],
                &[" sale del estado ", " pierde el estado "][..],
            ),
            Language::En => (
                &[" enters the state "][..],
                &[" leaves the state ", " loses the state "][..],
            ),
            Language::Fr => (
                &[" entre dans l'état ", " entre dans l’état "][..],
                &[
                    " sort de l'état ",
                    " perd l'état ",
                    " sort de l’état ",
                    " perd l’état ",
                ][..],
            ),
            Language::Pt => (
                &[" entra no estado "][..],
                &[" sai do estado ", " perde o estado "][..],
            ),
        };
        if let Some((target, effect)) = split_phrase(body, removed) {
            let target = label(target)?.to_owned();
            let effect = effect_label(effect)?.to_owned();
            self.states.remove(&(target.clone(), effect.to_lowercase()));
            return Some(EventKind::StateRemoved { target, effect });
        }
        let (actor, effect) = split_phrase(body, applied)?;
        let (source, target) = match actor.split_once(": ") {
            Some((source, target)) => (Some(label(source)?.to_owned()), label(target)?),
            None => (None, label(actor)?),
        };
        let effect = effect_label(effect)?.to_owned();
        let key = (target.to_owned(), effect.to_lowercase());
        if let Some(source) = &source {
            if self.states.len() >= MAX_EFFECTS {
                self.states.clear();
            }
            self.states.insert(key, source.clone());
        } else {
            self.states.remove(&key);
        }
        Some(EventKind::StateApplied {
            source,
            target: target.to_owned(),
            effect,
        })
    }

    fn effect_placed(&mut self, body: &str, language: Language) -> Option<EventKind> {
        let phrases: &[&str] = match language {
            Language::Es => &[": Pone el glifo ", ": Pone la trampa "],
            Language::En => &[" places the glyph ", " places the trap "],
            Language::Fr => &[" pose le glyphe ", " pose le piège "],
            Language::Pt => &[" coloca o glifo ", " coloca a armadilha "],
        };
        let (source, effect) = split_phrase(body, phrases)?;
        let source = label(source)?.to_owned();
        let effect = effect_label(effect)?.to_owned();
        if self.placed.len() >= MAX_EFFECTS {
            self.placed.clear();
        }
        let owner = self
            .placed
            .entry(effect.to_lowercase())
            .or_insert_with(|| Some(source.clone()));
        if owner.as_deref() != Some(source.as_str()) {
            *owner = None;
        }
        Some(EventKind::EffectPlaced { source, effect })
    }

    fn damage(&self, body: &str, language: Language) -> Option<EventKind> {
        let (target, value) = body.rsplit_once(':')?;
        let target = label(target)?.to_owned();
        let (amount, tail) = value
            .trim_start()
            .strip_prefix('-')?
            .split_once(match language {
                Language::Es => " PdV",
                Language::En => " HP",
                Language::Fr | Language::Pt => " PV",
            })?;
        let amount = damage_amount(amount, language)?;
        let mut groups = tail.trim();
        let mut element = None;
        let mut effect = None;
        let mut source = None;
        let mut blocked = false;
        let mut tag = None;
        while !groups.is_empty() {
            let (group, remaining) = groups.strip_prefix('(')?.split_once(')')?;
            let group_trimmed = group.trim();
            let key = group_trimmed.to_lowercase();
            if is_block_tag(&key) {
                blocked = true;
            } else if let Some(found) = parse_element_tag(&key) {
                element = element.or(Some(found));
            } else if label(group_trimmed).is_some() {
                let state_owner = self.states.get(&(target.clone(), key.clone()));
                let placed_owner = self.placed.get(&key).and_then(Option::as_ref);
                if effect.is_none() && (state_owner.is_some() || self.placed.contains_key(&key)) {
                    source = state_owner.or(placed_owner).cloned();
                    effect = Some(group_trimmed.to_owned());
                } else if tag.is_none() && !is_crit_tag(&key) {
                    tag = Some(group_trimmed.to_owned());
                }
            }
            groups = remaining.trim_start();
        }
        Some(EventKind::Damage {
            source,
            target,
            amount,
            element,
            effect,
            blocked,
            tag,
        })
    }
}

fn combat_body(line: &str) -> Option<(&str, &str)> {
    let (_, channel, body) = log_record(line)?;
    matches!(
        channel,
        "Información (combate)" | "Informação (combate)" | "Information (combat)" | "Fight Log"
    )
    .then_some((channel, body))
}

pub fn is_combat_log_line(line: &str) -> bool {
    combat_body(line).is_some()
}

/// True for recognized combat channel lines plus post-fight loot/kamas lines on the game channel.
pub fn is_combat_or_reward_log_line(line: &str) -> bool {
    let Some((_, channel, body)) = log_record(line) else {
        return false;
    };
    matches!(
        channel,
        "Información (combate)" | "Informação (combate)" | "Information (combat)" | "Fight Log"
    ) || game_reward_event(channel, body).is_some()
}

pub(crate) fn log_record(line: &str) -> Option<(u64, &str, &str)> {
    if line.len() > MAX_LINE_BYTES {
        return None;
    }
    let line = line.trim_end_matches('\r');
    if line.chars().any(|c| {
        c.is_control() || matches!(c, '<' | '>' | '\u{2028}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
    }) {
        return None;
    }
    let (timestamp, record) = line.split_once(" - [")?;
    let bytes = timestamp.as_bytes();
    if bytes.len() != 12
        || !bytes.iter().enumerate().all(|(i, c)| match i {
            2 | 5 => *c == b':',
            8 => *c == b',',
            _ => c.is_ascii_digit(),
        })
    {
        return None;
    }
    let hours: u64 = timestamp[..2].parse().ok()?;
    let minutes: u64 = timestamp[3..5].parse().ok()?;
    let seconds: u64 = timestamp[6..8].parse().ok()?;
    let milliseconds: u64 = timestamp[9..].parse().ok()?;
    if hours >= 24 || minutes >= 60 || seconds >= 60 {
        return None;
    }
    let (channel, body) = record.split_once("] ")?;
    Some((
        ((hours * 60 + minutes) * 60 + seconds) * 1000 + milliseconds,
        channel,
        body,
    ))
}

fn is_french(body: &str) -> bool {
    body.starts_with("--- Tour ")
        || body.starts_with("Combat terminé")
        || [
            " PV",
            " Armure",
            " points d'XP",
            " reportée",
            " reportées",
            "Passe son tour",
            "Invoque ",
            "l'état",
            "l’état",
            " pose le glyphe ",
            " pose le piège ",
            " lance le sort ",
        ]
        .iter()
        .any(|key| body.contains(key))
}

fn game_reward_event(channel: &str, body: &str) -> Option<(Language, EventKind)> {
    let language = match channel {
        "Información (juego)" => Language::Es,
        "Game Log" => Language::En,
        "Information (jeu)" => Language::Fr,
        _ => return None,
    };
    let body = body.trim_end();
    let loot_prefixes: &[&str] = match language {
        Language::Es => &["Has recogido "],
        Language::En => &["You have picked up "],
        Language::Fr => &["Vous avez ramassé ", "Vous avez ramasse "],
        Language::Pt => return None,
    };
    for prefix in loot_prefixes {
        if let Some(rest) = body.strip_prefix(prefix) {
            let (qty_text, item_text) = rest.split_once("x ")?;
            let quantity = damage_amount(qty_text.trim(), language)?;
            let item = label(item_text.trim().trim_end_matches('.'))?.to_owned();
            return Some((language, EventKind::LootPicked { item, quantity }));
        }
    }
    let kamas_prefixes: &[&str] = match language {
        Language::Es => &["Has ganado "],
        Language::En => &["You've earned ", "You’ve earned "],
        Language::Fr => &["Vous avez gagné ", "Vous avez gagne "],
        Language::Pt => return None,
    };
    for prefix in kamas_prefixes {
        if let Some(rest) = body.strip_prefix(prefix) {
            let trimmed = rest.trim_end_matches('.');
            let amount_text = trimmed
                .strip_suffix(" kamas")
                .or_else(|| trimmed.strip_suffix(" kama"))?;
            let amount = grouped_amount(amount_text.trim(), language)?;
            return Some((language, EventKind::KamasWon { amount }));
        }
    }
    None
}

// Adapted from TakTik's MIT-licensed log_lang.rs and turn_tracker.rs.
// Copyright (c) 2026 Utruna. See THIRD_PARTY_NOTICES.md.
fn spell_cast(body: &str, language: Language) -> Option<EventKind> {
    let (marker, critical_tags) = match language {
        Language::Es => (" lanza el hechizo ", &[" (Crítico)", " (Críticos)"][..]),
        Language::En => (" casts ", &[" (Critical)"][..]),
        Language::Fr => (" lance le sort ", &[" (Critiques)", " (Critique)"][..]),
        Language::Pt => return None,
    };
    let (caster, spell) = body.split_once(marker)?;
    let spell = spell.trim_end();
    let critical = critical_tags.iter().find_map(|tag| spell.strip_suffix(tag));
    let name = critical.unwrap_or(spell);
    let name = match language {
        Language::Fr => name.strip_suffix('.').unwrap_or(name),
        _ => name.strip_suffix('.')?,
    };
    Some(EventKind::SpellCast {
        caster: label(caster)?.to_owned(),
        spell: label(name)?.to_owned(),
        critical: critical.is_some(),
    })
}

fn summon_event(body: &str, language: Language) -> Option<EventKind> {
    let (summoner, message) = body.trim_end().split_once(": ")?;
    let summoner = label(summoner)?.to_owned();
    let (named_prefix, generic_prefix) = match language {
        Language::Es => ("Invoca un(a) ", "Invoca "),
        Language::En => ("Summons a(n) ", "Summons "),
        Language::Fr => ("Invoque un(e) ", "Invoque "),
        Language::Pt => return None,
    };
    if let Some(name) = message.strip_prefix(named_prefix) {
        let cleaned = label(name.trim_end_matches('.'))?.to_owned();
        return Some(EventKind::Summon {
            summoner,
            summon: Some(cleaned),
        });
    }
    if message.starts_with(generic_prefix) {
        return Some(EventKind::Summon {
            summoner,
            summon: None,
        });
    }
    None
}

fn combat_support_or_turn_message(body: &str, language: Language) -> Option<EventKind> {
    let body = body.trim_end();
    let carried_suffixes: &[&str] = match language {
        Language::Es => &[
            " segundo devuelto para el siguiente turno.",
            " segundos devueltos para el siguiente turno.",
            " segundo devuelto para el siguiente turno",
            " segundos devueltos para el siguiente turno",
        ],
        Language::En => &[
            " second carried over to the next turn.",
            " seconds carried over to the next turn.",
            " second carried over to the next turn",
            " seconds carried over to the next turn",
        ],
        Language::Fr => &[
            " seconde reportée pour le tour suivant.",
            " secondes reportées pour le tour suivant.",
            " seconde reportee pour le tour suivant.",
            " secondes reportees pour le tour suivant.",
        ],
        Language::Pt => &[],
    };
    for suffix in carried_suffixes {
        if let Some(seconds) = body.strip_suffix(suffix) {
            if !seconds.is_empty() && seconds.bytes().all(|byte| byte.is_ascii_digit()) {
                return Some(EventKind::TurnTimeCarried {
                    seconds: seconds.parse().ok()?,
                });
            }
            return None;
        }
    }
    let (target, message) = body.split_once(": ")?;
    let target = label(target)?;
    let skipped = match language {
        Language::Es => matches!(message, "Pasa su turno" | "Pasa su turno."),
        Language::En => matches!(message, "Misses a turn" | "Misses a turn."),
        Language::Fr => matches!(message, "Passe son tour" | "Passe son tour."),
        Language::Pt => false,
    };
    if skipped {
        return Some(EventKind::TurnSkipped {
            target: target.to_owned(),
        });
    }
    let xp_marker = match language {
        Language::Es => " puntos de XP",
        Language::En => " XP points",
        Language::Fr => " points d'XP",
        Language::Pt => return None,
    };
    if let Some((amount, tail)) = message
        .strip_prefix('+')
        .and_then(|value| value.split_once(xp_marker))
    {
        if tail.is_empty() || tail.starts_with('.') {
            return Some(EventKind::ExperienceGained {
                target: target.to_owned(),
                amount: grouped_amount(amount, language)?,
            });
        }
        return None;
    }
    let hp_unit = match language {
        Language::Es => " PdV",
        Language::En => " HP",
        Language::Fr => " PV",
        Language::Pt => return None,
    };
    if let Some((amount, tail)) = message
        .strip_prefix('+')
        .and_then(|value| value.split_once(hp_unit))
    {
        if annotated_value(tail) {
            let lifesteal = is_lifesteal_tail(tail);
            return Some(EventKind::HealingReceived {
                target: target.to_owned(),
                amount: damage_amount(amount, language)?,
                lifesteal,
            });
        }
        return None;
    }
    let armor_split = match language {
        Language::Es => message
            .split_once(" Armadura")
            .or_else(|| message.split_once(" armadura")),
        Language::En => message
            .split_once(" Armor")
            .or_else(|| message.split_once(" armor")),
        Language::Fr => message
            .split_once(" Armure")
            .or_else(|| message.split_once(" armure")),
        Language::Pt => None,
    };
    let (amount, tail) = armor_split?;
    if !annotated_value(tail) {
        return None;
    }
    Some(EventKind::ArmorRecorded {
        target: target.to_owned(),
        amount: damage_amount(amount, language)?,
    })
}

fn is_lifesteal_tail(tail: &str) -> bool {
    let lower = tail.to_lowercase();
    lower.contains("robo de vida")
        || lower.contains("health steal")
        || lower.contains("vol de vie")
}

fn is_block_tag(lower: &str) -> bool {
    matches!(
        lower,
        "¡anticipación!" | "anticipación" | "block!" | "parade !" | "parade!"
    )
}

fn is_crit_tag(lower: &str) -> bool {
    matches!(
        lower,
        "crítico" | "críticos" | "critical" | "critique" | "critiques"
    )
}

fn annotated_value(mut tail: &str) -> bool {
    while let Some(group) = tail.trim().strip_prefix('(') {
        let Some((description, rest)) = group.split_once(')') else {
            return false;
        };
        if description.is_empty() || description.contains(['<', '>', '(']) {
            return false;
        }
        tail = rest;
    }
    matches!(tail.trim(), "" | ".")
}

fn combat_ended(body: &str, language: Language) -> bool {
    let body = body.trim_end();
    let markers: &[&str] = match language {
        Language::Es => &["Combate terminado"],
        Language::En => &["Combat ended", "The fight is over"],
        Language::Fr => &["Combat terminé"],
        Language::Pt => &["Combate terminado"],
    };
    markers.iter().any(|marker| {
        body.strip_prefix(marker)
            .is_some_and(|tail| matches!(tail, "" | ".") || tail.starts_with(", "))
    })
}

fn round_number(body: &str, language: Language) -> Option<u32> {
    let prefix = match language {
        Language::Es | Language::Pt => "--- Turno ",
        Language::En => "--- Turn ",
        Language::Fr => "--- Tour ",
    };
    let number = body.strip_prefix(prefix)?.strip_suffix(" ---")?;
    number
        .parse()
        .ok()
        .filter(|&r| r > 0 && number.bytes().all(|b| b.is_ascii_digit()))
}

fn damage_amount(text: &str, language: Language) -> Option<u32> {
    u32::try_from(grouped_amount(text, language)?).ok()
}

fn grouped_amount(text: &str, language: Language) -> Option<u64> {
    let text = match language {
        Language::Fr => text.replace(['\u{202f}', '\u{00a0}'], " "),
        _ => text.to_owned(),
    };
    let separator = match language {
        Language::Es | Language::Pt => '.',
        Language::En => ',',
        Language::Fr => ' ',
    };
    let first = text.split(separator).next()?;
    if first.is_empty()
        || (text.contains(separator)
            && (first.len() > 3 || text.split(separator).skip(1).any(|s| s.len() != 3)))
    {
        return None;
    }
    let mut amount = 0_u64;
    for byte in text.bytes().filter(|&b| b != separator as u8) {
        if !byte.is_ascii_digit() {
            return None;
        }
        amount = amount
            .checked_mul(10)?
            .checked_add(u64::from(byte - b'0'))?;
    }
    (amount > 0 && amount < (1 << 53)).then_some(amount)
}

fn parse_element_tag(text: &str) -> Option<Element> {
    let base = text.split(" - ").next().unwrap_or(text).trim();
    Some(match base {
        "fuego" | "fire" | "feu" | "fogo" => Element::Fire,
        "agua" | "water" | "eau" | "água" => Element::Water,
        "tierra" | "earth" | "terre" | "terra" => Element::Earth,
        "aire" | "air" | "ar" => Element::Air,
        "luz" | "light" | "lumière" => Element::Light,
        "stasis" => Element::Stasis,
        "neutral" | "neutro" | "neutre" => Element::Neutral,
        "cromático" | "chromatic" | "chromatique" => Element::Chromatic,
        _ => return None,
    })
}

fn split_phrase<'a>(body: &'a str, phrases: &[&str]) -> Option<(&'a str, &'a str)> {
    phrases.iter().find_map(|phrase| body.split_once(phrase))
}

fn label(text: &str) -> Option<&str> {
    let text = text.trim();
    (!text.is_empty()
        && text.len() <= 160
        && text.chars().all(|c| {
            c.is_alphanumeric()
                || matches!(
                    c,
                    ' ' | '-' | '\'' | '’' | '_' | '·' | '\u{0300}'..='\u{036f}'
                )
        }))
    .then_some(text)
}

fn effect_label(text: &str) -> Option<&str> {
    let text = text.trim().trim_end_matches('.');
    let text = if let Some(inner) = text.strip_prefix('\'') {
        inner.strip_suffix('\'')?
    } else if let Some(inner) = text.strip_prefix('"') {
        inner.strip_suffix('"')?
    } else {
        text
    };
    label(text)
}

#[cfg(target_arch = "wasm32")]
mod web {
    use super::*;
    use wasm_bindgen::prelude::*;

    #[wasm_bindgen(js_name = LogParser)]
    pub struct WebLogParser(LogParser);

    #[wasm_bindgen(js_class = LogParser)]
    impl WebLogParser {
        #[wasm_bindgen(constructor)]
        pub fn new() -> Self {
            Self(LogParser::default())
        }

        #[wasm_bindgen(js_name = parseLine)]
        pub fn parse_line(&mut self, line: &str) -> Result<Option<String>, JsValue> {
            self.0
                .parse_line(line)
                .map(|event| {
                    serde_json::to_string(&event)
                        .map_err(|error| JsValue::from_str(&error.to_string()))
                })
                .transpose()
        }

        pub fn reset(&mut self) {
            self.0.reset();
        }
    }
}
