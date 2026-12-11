//! Real-time Wakfu combat turn tracker, multi-client deduplicator, summon owner resolver,
//! and DoT / effect attributor.
//! Adapted from TakTik (MIT, Copyright (c) 2026 Utruna) with Elioscope upgrades:
//! - Attributes delayed DoT damage (`Hemofilia`, poisons, marks) outside ally turns
//! - Records full enemy roster (`breedId` + count + wave detection) and challenges

use regex::Regex;
use serde::Serialize;
use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::LazyLock;

use super::fight_recap::{parse_tags, FightRecorder};
use super::log_lang::normalize_line;

const COPY_WINDOW_MS: i64 = 400;
const CAST_COPY_PROOF_MS: i64 = 150;
const MAX_RECENT_MESSAGES: usize = 64;

/// Training dummy breed IDs (e.g. Saco de Papas / Sac à patates = 2335) are always targets.
const TARGET_DUMMY_BREEDS: &[u32] = &[2335];

static LOG_TIME: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\b(\d{2}):(\d{2}):(\d{2}),(\d{3})\b").expect("valid regex"));

static FIGHTER_JOIN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\[_FL_\]\s+fightId=(\d+)\s+(.+?)\s+breed\s*:\s*(\d+)\s+\[[^\]]+\]\s+isControlledByAI=(true|false)")
        .expect("valid regex")
});

static FIGHT_END: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[FIGHT\]\s+End fight\b").expect("valid regex"));

static COMBAT_PREFIX: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[Information\s+\(combat\)\]\s*(.*)$").expect("valid regex"));

static GAME_PREFIX: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[Information\s+\(jeu\)\]\s*(.*)$").expect("valid regex"));

static CAST: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(.+?)\s+lance\s+le\s+sort\s+(.+?)(?:\s*\(|$)").expect("valid regex")
});
static CRITICAL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)\(Critiques?\)").expect("valid regex"));
static DAMAGE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(.+?):\s+-([0-9][0-9\s.,]*)\s+PV\b(.*)$").expect("valid regex")
});
static HEAL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(.+?):\s+\+([0-9][0-9\s.,]*)\s+PV\b(.*)$").expect("valid regex")
});
static ARMOR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(.+?):\s+([0-9][0-9\s.,]*)\s+Armure\b(.*)$").expect("valid regex")
});
static INVOKE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(.+?):\s+Invoque(?:\s+un\(e\)\s+(.+?))?\s*$").expect("valid regex")
});
/// A state with a level on a fighter, in any language:
/// `Saco de Papas: Hemofilia (Niv. 159)`, `Saco de Papas: Hemorragia (+10 niv.)`.
static STATE_LEVEL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)^(.+?):\s+(.+?)\s+\((?:\+(\d+)\s*(?:niv|lvl|nv|lv)\.?|(?:niv|lvl|nv|lv)\.?\s*(\d+))\)\s*(?:\((.+)\))?$",
    )
    .expect("valid regex")
});
/// `Lordz Yuca: ya no se encuentra bajo el estado 'Baliza Afilada'` (Spanish verified).
static STATE_END: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)^(.+?):\s+(?:ya no se encuentra bajo el estado|n'est plus sous l'état|is no longer under the state|não está mais sob o estado)\s+'(.+)'",
    )
    .expect("valid regex")
});
/// Any `Name: … (Source)` line, to count passive activations on allies.
/// `Bulbambú: -40 resistencia elemental (Hechizo)`: resistance change on a fighter.
/// Spanish verified; French and English forms are best effort.
static RESIST_CHANGE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)^(.+?):\s+([+-]?\d[\d.,]*)\s+(?:de\s+)?(?:resistencia\s+(elemental|fuego|agua|tierra|aire)|r[ée]sistance\s+([ée]l[ée]mentaire|feu|eau|terre|air)|(elemental|fire|water|earth|air)\s+resistance)\b",
    )
    .expect("valid regex")
});
static SUBJECT: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(.+?):\s").expect("valid regex"));
static RETURNED_SECONDS: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^([0-9]+)\s+secondes?\s+report[ée]es?\s+pour\s+le\s+tour\s+suivant\.?$")
        .expect("valid regex")
});
static MISSED_TURN: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"Passe\s+son\s+tour").expect("valid regex"));
static COMBAT_END: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^Combat\s+termin[ée]\b").expect("valid regex"));
static XP_GAINED: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\+([0-9][0-9\s.,]*)\s+points\s+d'XP\b").expect("valid regex"));
static XP_LEVELS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)\+([0-9]+)\s+(?:nivel|niveles|level|levels|niveau|niveaux)\b").expect("valid regex"));
static XP_NEXT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:Próximo\s+nivel\s+en|Next\s+level\s+in|Prochain\s+niveau\s+(?:dans|à))\s*:?\s*([0-9][0-9\s.,]*)").expect("valid regex")
});
static ITEMS_DESTROYED: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^Vous\s+avez\s+détruit\s+([0-9]+)\s+objets\s+et\s+obtenu\s+([0-9]+)\s+ressources").expect("valid regex")
});
static ITEMS_WAITING: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^Vous\s+avez\s+([0-9]+)\s+nouveaux\s+objets\s+en\s+attente\s*:\s*(.+?)\.?$").expect("valid regex")
});
static LEVEL_TOTAL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(.+?)\s+a\s+gagné\s+un\s+niveau\s+\(total\s*:\s*([0-9]+)\)").expect("valid regex")
});
static XP_EARNER: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(.+?)\s*:\s*\+[0-9]").expect("valid regex"));
static KO_LINE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(.+?)\s+est\s+hors-combat\b").expect("valid regex"));
static LOOT_PICKED: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"Vous\s+avez\s+ramass[ée]\s+([0-9][0-9\s.,]*)\s*x\s+(.+?)\s*\.?$").expect("valid regex"));
static ITEM_USED: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^Vous venez d'utiliser\s*:\s*(.+?)\s*\.?$").expect("valid regex"));
static ITEM_LOST: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^Vous avez perdu\s+([0-9][0-9\s.,]*)\s*x\s+(.+?)\s*\.?$").expect("valid regex"));
static PARTY_JOIN: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(.+?) a rejoint le groupe\.?$").expect("valid regex"));
static PARTY_LOGOUT: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(.+?) vient de quitter notre monde\.?$").expect("valid regex"));
static DEVOTION: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^\+([0-9][0-9\s.,]*)\s+pts?\.?\s+de citoyenneté\s+\(Dévotion\)\.?$").expect("valid regex"));
static KAMAS_LOST: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^Vous\s+avez\s+perdu\s+([0-9][0-9\s.,]*?)\s+kamas?\.?$").expect("valid regex"));
static KAMAS_WON: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"Vous\s+avez\s+gagn[ée]\s+([0-9][0-9\s.,]*)\s+kamas?").expect("valid regex"));
static CHALLENGE_OK: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^Challenge\s+r[ée]ussi\s*:\s*(.+)$").expect("valid regex"));
static CHALLENGE_FAIL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^Challenge\s+[ée]chou[ée]\s*:\s*(.+)$").expect("valid regex"));

fn parse_amount(raw: &str) -> u64 {
    let digits: String = raw.chars().filter(char::is_ascii_digit).collect();
    digits.parse().unwrap_or(0)
}

pub(super) fn log_timestamp(prefix: &str) -> Option<&str> {
    LOG_TIME.find(prefix).map(|timestamp| timestamp.as_str())
}

pub fn log_time_ms(line: &str) -> Option<i64> {
    let c = LOG_TIME.captures(line)?;
    let h: i64 = c[1].parse().ok()?;
    let m: i64 = c[2].parse().ok()?;
    let s: i64 = c[3].parse().ok()?;
    let ms: i64 = c[4].parse().ok()?;
    Some(((h * 3600 + m * 60 + s) * 1000) + ms)
}

fn expired(at: i64, now: i64) -> bool {
    let diff = if now >= at { now - at } else { (86_400_000 - at) + now };
    diff > COPY_WINDOW_MS
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CastEvent {
    pub fighter: String,
    pub caster: String,
    pub spell: String,
    pub crit: bool,
    pub turn_id: u64,
    pub breed_id: Option<u32>,
    pub summoning_spell: Option<String>,
}

#[derive(Debug, Clone)]
struct Turn {
    character_name: String,
    turn_id: u64,
    total: u64,
    heal: u64,
    armor: u64,
}

#[derive(Debug, Clone)]
struct Summon {
    owner: String,
    spell: Option<String>,
    breed: Option<u32>,
}

#[derive(Debug, Clone)]
struct CastGroup {
    at: i64,
    count: u32,
    proven_copies: u32,
}

pub struct TurnTracker {
    pub recorder: FightRecorder,
    fight_id: Option<String>,
    last_wave_clock: Option<i64>,
    turn: Option<Turn>,
    last_turn: Option<Turn>,
    last_ally_turn: Option<Turn>,
    next_turn_id: u64,
    allies: HashMap<String, u32>,
    enemy_breeds: HashSet<u32>,
    enemy_names: HashSet<String>,
    summons: HashMap<String, Summon>,
    pending_summon: Option<Summon>,
    last_spell: HashMap<String, String>,
    fight_totals: HashMap<String, u64>,
    /// Last ally that hit each foe; owner of last resort for delayed damage.
    last_hitter: HashMap<String, String>,
    /// Spells each ally has cast in this fight.
    spells_cast: HashMap<String, HashSet<String>>,
    copies: u32,
    cast_groups: Vec<(String, CastGroup)>,
    lone_cast: Option<String>,
    recent_lines: VecDeque<(String, i64, u32)>,
}

impl Default for TurnTracker {
    fn default() -> Self {
        Self::new()
    }
}

impl TurnTracker {
    pub fn new() -> Self {
        Self {
            recorder: FightRecorder::default(),
            fight_id: None,
            last_wave_clock: None,
            turn: None,
            last_turn: None,
            last_ally_turn: None,
            next_turn_id: 1,
            allies: HashMap::new(),
            enemy_breeds: TARGET_DUMMY_BREEDS.iter().copied().collect(),
            enemy_names: HashSet::new(),
            summons: HashMap::new(),
            pending_summon: None,
            last_spell: HashMap::new(),
            fight_totals: HashMap::new(),
            last_hitter: HashMap::new(),
            spells_cast: HashMap::new(),
            copies: 1,
            cast_groups: Vec::new(),
            lone_cast: None,
            recent_lines: VecDeque::new(),
        }
    }

    pub fn reset(&mut self) {
        self.recorder.reset();
        self.fight_id = None;
        self.last_wave_clock = None;
        self.forget_fighters();
        self.copies = 1;
        self.cast_groups.clear();
        self.lone_cast = None;
        self.recent_lines.clear();
    }

    /// Returns `(owner, turn_id, damage, heal, armor, is_live_ally_turn)`.
    /// While an enemy plays, falls back to the last ally turn so the HUD stays readable.
    pub fn display_turn_state(&self) -> Option<(String, u64, u64, u64, u64, bool)> {
        if let Some(t) = self.turn.as_ref().filter(|t| self.is_ally(&t.character_name)) {
            return Some((t.character_name.clone(), t.turn_id, t.total, t.heal, t.armor, true));
        }
        self.last_ally_turn
            .as_ref()
            .map(|t| (t.character_name.clone(), t.turn_id, t.total, t.heal, t.armor, false))
    }

    pub fn current_turn_owner(&self) -> Option<(&str, u64, u64)> {
        self.turn
            .as_ref()
            .map(|t| (t.character_name.as_str(), t.turn_id, t.total))
    }

    pub fn process_raw_line(&mut self, raw_line: &str) -> Option<CastEvent> {
        let line = normalize_line(raw_line);
        self.process_canonical_line(&line)
    }

    fn process_canonical_line(&mut self, line: &str) -> Option<CastEvent> {
        let clock = log_time_ms(line);
        self.recorder.set_clock(clock);

        if let Some(join) = FIGHTER_JOIN.captures(line) {
            let fight_id = join[1].to_string();
            let name = join[2].trim().to_string();
            let breed_id: u32 = join[3].parse().unwrap_or(0);
            let ai_controlled = &join[4] == "true";

            if self.fight_id.as_deref() != Some(fight_id.as_str()) {
                self.fight_id = Some(fight_id.clone());
                self.last_wave_clock = clock;
                self.forget_fighters();
                self.recorder.start(Some(fight_id));
            }
            let pending = self.pending_summon.take();
            if !ai_controlled {
                self.allies.insert(name.clone(), breed_id);
                self.recorder.add_ally(&name, breed_id);
            } else {
                let summoned_by_ally = pending
                    .as_ref()
                    .is_some_and(|p| self.allies.contains_key(&p.owner));
                if !summoned_by_ally {
                    self.enemy_breeds.insert(breed_id);
                    self.enemy_names.insert(name.clone());
                    // Only count a new wave when non-summoned mobs spawn > 8s after the previous wave.
                    let is_reinforcement = match (self.last_wave_clock, clock) {
                        (Some(prev), Some(now)) if now > prev + 8000 => {
                            self.last_wave_clock = Some(now);
                            true
                        }
                        (None, Some(now)) => {
                            self.last_wave_clock = Some(now);
                            false
                        }
                        _ => false,
                    };
                    self.recorder.add_enemy(&name, breed_id, is_reinforcement);
                }
                if let Some(p) = pending {
                    self.summons.insert(
                        name,
                        Summon {
                            breed: Some(breed_id),
                            ..p
                        },
                    );
                }
            }
            return None;
        }

        if FIGHT_END.is_match(line) {
            self.end_fight();
            return None;
        }

        if let Some(game) = GAME_PREFIX.captures(line) {
            let body = game.get(1).map_or("", |m| m.as_str()).trim();
            if let Some(points) = DEVOTION.captures(body) {
                self.recorder.devotion(parse_amount(&points[1]));
                return None;
            }
            if let Some(member) = PARTY_JOIN.captures(body) {
                self.recorder.party_join(member[1].trim());
                return None;
            }
            if body.trim_end_matches('.') == "Vous ne faites plus partie d'un groupe" {
                self.recorder.party_leave(None);
                return None;
            }
            if let Some(member) = PARTY_LOGOUT.captures(body) {
                self.recorder.party_leave(Some(member[1].trim()));
                return None;
            }
            if let Some(item) = ITEM_USED.captures(body) {
                self.recorder.consumed(item[1].trim(), 0, 1);
                return None;
            }
            if let Some(item) = ITEM_LOST.captures(body) {
                self.recorder.consumed(item[2].trim(), parse_amount(&item[1]), 0);
                return None;
            }
            if let Some(kamas) = KAMAS_LOST.captures(body) {
                self.recorder.kamas_lost(parse_amount(&kamas[1]));
                return None;
            }
            // Outside a fight, "X: +N points d'XP" is a job (Peletero, Leñador…).
            if let Some(xp_cap) = XP_GAINED.captures(body) {
                if let Some(job) = XP_EARNER.captures(body) {
                    let next = XP_NEXT.captures(body).map(|c| parse_amount(&c[1]));
                    let levels = XP_LEVELS.captures(body).and_then(|c| c[1].parse::<u32>().ok());
                    self.recorder.job_xp(job[1].trim(), parse_amount(&xp_cap[1]), levels, next);
                }
                return None;
            }
            if let Some(loot) = LOOT_PICKED.captures(body) {
                let qty = parse_amount(&loot[1]);
                let name = loot[2].trim();
                if qty > 0 && !name.is_empty() {
                    self.recorder.loot(Some((name, qty)));
                }
                return None;
            }
            if let Some(c) = ITEMS_DESTROYED.captures(body) {
                self.recorder.destroyed(parse_amount(&c[1]), parse_amount(&c[2]));
                return None;
            }
            if let Some(c) = ITEMS_WAITING.captures(body) {
                let qty = parse_amount(&c[1]);
                if qty > 0 {
                    self.recorder.waiting(c[2].trim(), qty);
                }
                return None;
            }
            if let Some(c) = LEVEL_TOTAL.captures(body) {
                if let Ok(level) = c[2].parse::<u32>() {
                    self.recorder.level_total(c[1].trim(), level);
                }
                return None;
            }
            if let Some(kamas) = KAMAS_WON.captures(body) {
                let qty = parse_amount(&kamas[1]);
                if qty > 0 {
                    self.recorder.kamas(qty);
                }
                return None;
            }
            if let Some(c) = CHALLENGE_OK.captures(body) {
                self.recorder.add_challenge(c[1].trim(), true, Default::default());
                return None;
            }
            if let Some(c) = CHALLENGE_FAIL.captures(body) {
                let turn_of = self.turn.as_ref().map(|t| t.character_name.clone());
                let moment = super::fight_recap::ChallengeMoment {
                    spell: turn_of.as_ref().and_then(|name| self.last_spell.get(name).cloned()),
                    ally_turn: turn_of.as_deref().is_some_and(|name| self.is_ally(name)),
                    turn_of,
                };
                self.recorder.add_challenge(c[1].trim(), false, moment);
                return None;
            }
            return None;
        }

        let Some(combat) = COMBAT_PREFIX.captures(line) else {
            return None;
        };
        let message = combat.get(1).map_or("", |m| m.as_str()).trim();
        if self.is_extra_copy(message, clock) {
            return None;
        }
        self.pending_summon = None;

        if COMBAT_END.is_match(message) {
            self.end_fight();
            return None;
        }
        // Emergency mode: when Wakfu stops writing wakfu.log (a failed rotation, see `LogStall`)
        // no fighter list arrives and `fight_id` stays empty, so nobody would be an ally. The
        // players who were allies in saved fights are taken as allies again. Only casts and
        // damage do it: other lines (XP after the end) would open a phantom fight.
        if self.fight_id.is_none() {
            if let Some(cast) = CAST.captures(message) {
                self.adopt_remembered_ally(cast[1].trim());
            } else if let Some(hit) = DAMAGE.captures(message) {
                self.adopt_remembered_ally(hit[1].trim());
            }
        }
        if let Some(returned) = RETURNED_SECONDS.captures(message) {
            if let Some(turn) = &self.turn
                && let Ok(seconds) = returned[1].parse()
            {
                self.recorder.returned_seconds(&turn.character_name, turn.turn_id, seconds);
            }
            self.close_turn();
            return None;
        }
        if MISSED_TURN.is_match(message) {
            self.close_turn();
            return None;
        }
        if let Some(xp_cap) = XP_GAINED.captures(message) {
            let earner = XP_EARNER.captures(message).map(|c| c[1].trim().to_string());
            let xp_amount = parse_amount(&xp_cap[1]);
            let levels = XP_LEVELS
                .captures(message)
                .and_then(|c| c[1].parse::<u32>().ok())
                .unwrap_or(0);
            let next = XP_NEXT.captures(message).map(|c| parse_amount(&c[1]));
            self.recorder.victory(earner.as_deref(), xp_amount, levels, next);
            return None;
        }
        if let Some(ko_cap) = KO_LINE.captures(message) {
            let victim = ko_cap[1].trim();
            if !self.is_ally(victim) {
                let killer = self
                    .turn
                    .as_ref()
                    .filter(|t| self.is_ally(&t.character_name))
                    .or(self.last_ally_turn.as_ref())
                    .map(|t| t.character_name.clone());
                self.recorder.record_kill(killer.as_deref());
            }
            return None;
        }

        if let Some(cast) = CAST.captures(message) {
            let caster = cast[1].trim().to_string();
            let spell = cast[2].trim().to_string();
            self.last_spell.insert(caster.clone(), spell.clone());
            let actor = self.owner_of(&caster).unwrap_or_else(|| caster.clone());
            self.spells_cast.entry(actor.clone()).or_default().insert(spell.clone());
            if !self.turn.as_ref().is_some_and(|t| t.character_name == actor) {
                self.close_turn();
                let carried = self
                    .last_turn
                    .take()
                    .filter(|t| actor != caster && t.character_name == actor);
                self.turn = Some(match carried {
                    Some(turn) => turn,
                    None => {
                        let turn_id = self.next_turn_id;
                        self.next_turn_id += 1;
                        Turn {
                            character_name: actor.clone(),
                            turn_id,
                            total: 0,
                            heal: 0,
                            armor: 0,
                        }
                    }
                });
            }
            let turn_id = self.turn.as_ref().map_or(0, |t| t.turn_id);
            let summoning_spell = self.summoning_spell_of(&caster);
            let crit = CRITICAL.is_match(message);
            self.recorder
                .cast(&actor, turn_id, &caster, &spell, crit, summoning_spell.clone());
            if self.is_ally(&actor) {
                return Some(CastEvent {
                    breed_id: self.allies.get(&actor).copied(),
                    fighter: actor,
                    caster,
                    spell,
                    crit,
                    turn_id,
                    summoning_spell,
                });
            }
            return None;
        }

        if let Some(invoke) = INVOKE.captures(message) {
            let owner = invoke[1].trim().to_string();
            let summon = Summon {
                spell: self.last_spell.get(&owner).cloned(),
                owner,
                breed: None,
            };
            if let Some(named) = invoke.get(2) {
                let n = named.as_str().trim().to_string();
                if !n.is_empty() {
                    self.summons.insert(n, summon.clone());
                }
            }
            self.pending_summon = Some(summon);
            return None;
        }

        if let Some(damage) = DAMAGE.captures(message) {
            let target = damage[1].trim();
            let amount = parse_amount(&damage[2]);
            if amount == 0 {
                return None;
            }
            self.recorder.observe_damage(amount);
            let tags = parse_tags(&damage[3]);
            let turn_owner = self.turn.as_ref().map(|t| t.character_name.clone());
            let owner_is_ally = turn_owner
                .as_deref()
                .is_some_and(|owner| self.is_ally(owner));
            let target_is_ally = self.is_ally(target);

            if target_is_ally && !owner_is_ally {
                let hurt = self.owner_of(target).unwrap_or_else(|| target.to_string());
                self.recorder.taken(&hurt, amount);
            }

            // Upgrade over stock TakTik: credit DoTs / bleeds (like Sram's Hemofilia)
            // ticking on a foe at start of enemy turn or between turns!
            if !target_is_ally && !owner_is_ally {
                let dot_owner = tags
                    .source
                    .as_deref()
                    .and_then(|src| self.recorder.effect_owner(src))
                    .or_else(|| self.last_hitter.get(target).cloned())
                    .or_else(|| self.recorder.sole_ally());
                if let Some(ally) = dot_owner {
                    // A hit with no source tag right after the ally's turn closed, before anyone
                    // else acts, is the tail of the last spell they cast (Rogue's Detonación,
                    // bomb blasts): Wakfu writes "seconds returned" before the damage lands.
                    let mut tags = tags;
                    let just_closed = self.turn.is_none()
                        && self.last_turn.as_ref().is_some_and(|t| t.character_name == ally);
                    if tags.source.is_none() && just_closed {
                        tags.source = self.last_spell.get(&ally).cloned();
                    }
                    self.credit_indirect(&ally, target, amount, tags);
                    return None;
                }
            }
            // An effect of another ally (a bleed, a glyph) that lands during this
            // ally's turn belongs to the ally who put it.
            if owner_is_ally && !target_is_ally {
                let turn_owner = turn_owner.as_deref().unwrap_or_default();
                let other = tags.source.as_deref().and_then(|src| {
                    let cast_it = self.spells_cast.get(turn_owner).is_some_and(|s| s.contains(src));
                    self.recorder
                        .effect_owner(src)
                        .filter(|owner| owner != turn_owner && !cast_it && self.is_ally(owner))
                });
                if let Some(ally) = other {
                    self.credit_indirect(&ally, target, amount, tags);
                    return None;
                }
            }

            let Some(turn_owner) = turn_owner else {
                return None;
            };
            // Defense-in-depth: if wakfu.log rotated before we saw initial ally [_FL_] lines,
            // a non-enemy fighter hitting a known AI enemy is an ally!
            let owner_is_ally = if !owner_is_ally
                && !self.enemy_names.contains(&turn_owner)
                && self.enemy_names.contains(target)
            {
                self.allies.entry(turn_owner.clone()).or_insert(0);
                self.recorder.add_ally(&turn_owner, 0);
                true
            } else {
                owner_is_ally
            };
            if owner_is_ally && target_is_ally {
                return None;
            }
            let turn_id = self.turn.as_ref().map_or(0, |t| t.turn_id);
            if owner_is_ally && !self.is_ally(target) {
                self.last_hitter.insert(target.to_string(), turn_owner.clone());
            }
            self.recorder
                .hit(&turn_owner, turn_id, target, amount, tags, owner_is_ally);
            if let Some(turn) = self.turn.as_mut() {
                turn.total += amount;
            }
            *self.fight_totals.entry(turn_owner).or_insert(0) += amount;
            return None;
        }

        let ally_turn = self
            .turn
            .as_ref()
            .filter(|t| self.is_ally(&t.character_name))
            .map(|t| (t.character_name.clone(), t.turn_id));
        if let Some((owner, _)) = &ally_turn {
            if let Some(effect) = parse_tags(message).source {
                self.recorder.observe_effect(&effect, owner);
            }
        }
        // States on a foe: the ally in turn put them. A state that shows up right
        // after an ally's turn closed (Sram's Hemofilia) belongs to that ally.
        if let Some(change) = RESIST_CHANGE.captures(message) {
            let target = change[1].trim();
            if !self.is_ally(target) {
                let amount: i64 = {
                    let raw = &change[2];
                    let digits: String = raw.chars().filter(char::is_ascii_digit).collect();
                    let value: i64 = digits.parse().unwrap_or(0);
                    if raw.starts_with('-') { -value } else { value }
                };
                let word = change.get(3).or(change.get(4)).or(change.get(5)).map_or("", |m| m.as_str()).to_lowercase();
                let element = match word.as_str() {
                    "fuego" | "feu" | "fire" => "fire",
                    "agua" | "eau" | "water" => "water",
                    "tierra" | "terre" | "earth" => "earth",
                    "aire" | "air" => "air",
                    _ => "all",
                };
                if amount != 0 {
                    self.recorder.resist_change(target, element, amount);
                }
            }
        }
        if let Some(end) = STATE_END.captures(message) {
            self.recorder.end_state(end[1].trim(), end[2].trim());
            return None;
        }
        // Passives that fire on an ally: `Lordz Yuca: 30% de daños infligidos (Esquivo)`.
        if let (Some(subject), Some(source)) = (SUBJECT.captures(message), parse_tags(message).source) {
            let subject = subject[1].trim();
            if self.is_ally(subject) && !source.contains("niv") && !source.contains("Niv") {
                let owner = self.owner_of(subject).unwrap_or_else(|| subject.to_string());
                self.recorder.add_proc(&owner, &source);
            }
        }
        if let Some(state) = STATE_LEVEL.captures(message) {
            let target = state[1].trim();
            let level = state
                .get(3)
                .or(state.get(4))
                .and_then(|m| m.as_str().parse::<u32>().ok())
                .unwrap_or(0);
            let source = state.get(5).map(|m| m.as_str().trim());
            let state_name = state[2].trim();
            self.recorder.set_state(target, state_name, level, source);
            // Learn which spell gives each state, for its icon: the passive in the
            // line, else the spell the fighter in turn just cast.
            let giver = source.map(str::to_string).or_else(|| {
                let owner = self.turn.as_ref()?.character_name.clone();
                self.recorder.last_spell(&owner)
            });
            if let Some(giver) = giver {
                self.recorder.learn_state_spell(state_name, &giver);
            }
            if !self.is_ally(target) {
                let owner = match &self.turn {
                    Some(t) => Some(t.character_name.clone()).filter(|n| self.is_ally(n)),
                    None => self.last_ally_turn.as_ref().map(|t| t.character_name.clone()),
                };
                if let Some(owner) = owner {
                    self.recorder.set_effect_owner(state[2].trim(), &owner);
                }
            }
        }

        if let Some(heal) = HEAL.captures(message) {
            let target = heal[1].trim();
            if self.is_ally(target) {
                let healed = self.owner_of(target).unwrap_or_else(|| target.to_string());
                let turn = ally_turn.as_ref().map(|(o, id)| (o.as_str(), *id));
                let amount = parse_amount(&heal[2]);
                if let Some(healer) =
                    self.recorder
                        .heal(turn, &healed, target, amount, parse_tags(&heal[3]))
                {
                    if let Some(t) = self.turn.as_mut().filter(|t| t.character_name == healer) {
                        t.heal += amount;
                    }
                }
            }
            return None;
        }

        if let Some(armor) = ARMOR.captures(message) {
            let target = armor[1].trim();
            if self.is_ally(target) {
                let gainer = self.owner_of(target).unwrap_or_else(|| target.to_string());
                let turn = ally_turn.as_ref().map(|(o, id)| (o.as_str(), *id));
                let amount = parse_amount(&armor[2]);
                if let Some(giver) =
                    self.recorder
                        .armor(turn, &gainer, target, amount, parse_tags(&armor[3]))
                {
                    if let Some(t) = self.turn.as_mut().filter(|t| t.character_name == giver) {
                        t.armor += amount;
                    }
                }
            }
        }
        None
    }

    fn adopt_remembered_ally(&mut self, name: &str) {
        if self.allies.contains_key(name) {
            return;
        }
        if let Some(breed) = self.recorder.past_ally(name) {
            self.allies.insert(name.to_string(), breed);
            self.recorder.add_ally(name, breed);
        }
    }

    pub fn is_ally(&self, name: &str) -> bool {
        if self.allies.contains_key(name) {
            return true;
        }
        self.owner_of(name)
            .is_some_and(|owner| self.allies.contains_key(&owner))
    }

    fn summon_of(&self, name: &str) -> Option<&Summon> {
        self.summons
            .get(name)
            .filter(|s| s.breed.is_none_or(|b| !self.enemy_breeds.contains(&b)))
    }

    pub fn owner_of(&self, name: &str) -> Option<String> {
        let mut owner: Option<&str> = None;
        let mut seen: HashSet<&str> = HashSet::new();
        let mut current = self.summon_of(name);
        while let Some(s) = current {
            if !seen.insert(s.owner.as_str()) {
                break;
            }
            owner = Some(s.owner.as_str());
            current = self.summon_of(&s.owner);
        }
        owner.map(str::to_string)
    }

    pub fn summoning_spell_of(&self, name: &str) -> Option<String> {
        self.summon_of(name).and_then(|s| s.spell.clone())
    }

    fn credit_indirect(&mut self, ally: &str, target: &str, amount: u64, tags: super::fight_recap::EffectTags) {
        self.last_hitter.insert(target.to_string(), ally.to_string());
        self.recorder.hit_outside(ally, target, amount, tags, true);
        *self.fight_totals.entry(ally.to_string()).or_insert(0) += amount;
    }

    fn close_turn(&mut self) {
        if let Some(turn) = self.turn.take() {
            if self.is_ally(&turn.character_name) {
                self.last_ally_turn = Some(turn.clone());
            }
            self.last_turn = Some(turn);
        }
    }

    fn end_fight(&mut self) {
        self.close_turn();
        self.recorder.finish();
        self.fight_id = None;
        self.last_wave_clock = None;
        self.forget_fighters();
    }

    fn forget_fighters(&mut self) {
        self.turn = None;
        self.last_turn = None;
        self.last_ally_turn = None;
        self.allies.clear();
        self.enemy_breeds = TARGET_DUMMY_BREEDS.iter().copied().collect();
        self.enemy_names.clear();
        self.summons.clear();
        self.pending_summon = None;
        self.last_spell.clear();
        self.fight_totals.clear();
        self.last_hitter.clear();
        self.spells_cast.clear();
    }

    fn is_extra_copy(&mut self, message: &str, now: Option<i64>) -> bool {
        let Some(now) = now else { return false };

        let mut i = 0;
        while i < self.cast_groups.len() {
            if !expired(self.cast_groups[i].1.at, now) {
                i += 1;
                continue;
            }
            let (key, group) = self.cast_groups.remove(i);
            if group.count >= self.copies {
                self.lone_cast = None;
            } else if self.lone_cast.as_ref().is_some_and(|lone| *lone != key) {
                self.copies = group.count.max(1);
                self.lone_cast = None;
            } else {
                self.lone_cast = Some(key);
            }
        }
        if CAST.is_match(message) {
            let index = match self.cast_groups.iter().position(|(key, _)| key == message) {
                Some(index) => index,
                None => {
                    self.cast_groups.push((
                        message.to_string(),
                        CastGroup {
                            at: now,
                            count: 0,
                            proven_copies: 0,
                        },
                    ));
                    self.cast_groups.len() - 1
                }
            };
            let group = &mut self.cast_groups[index].1;
            group.count += 1;
            if now - group.at <= CAST_COPY_PROOF_MS {
                group.proven_copies += 1;
            }
            self.copies = self.copies.max(group.proven_copies);
        }

        if self.copies <= 1 {
            return false;
        }
        while self
            .recent_lines
            .front()
            .is_some_and(|(_, at, _)| expired(*at, now))
        {
            self.recent_lines.pop_front();
        }
        if let Some((_, _, seen)) = self
            .recent_lines
            .iter_mut()
            .rev()
            .find(|(m, _, _)| m == message)
        {
            if *seen < self.copies {
                *seen += 1;
                return true;
            }
        }
        if self.recent_lines.len() >= MAX_RECENT_MESSAGES {
            self.recent_lines.pop_front();
        }
        self.recent_lines.push_back((message.to_string(), now, 1));
        false
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn counts_devotion_inside_a_fight_and_preserves_positive_points_outside() {
        let mut tracker = TurnTracker::new();
        for line in [
            "02:28:15,000 - [Información (combate)] Objetivo: -100 PdV (Fuego)",
            "02:28:18,000 - [Game Log] +5 citizenship points (Devotion).",
            "02:28:19,542 - [FIGHT] End fight",
            "02:29:23,953 - [Información (juego)] +10 pts de ciudadanía (Devoción).",
            "02:29:24,100 - [Información (juego)] -10 pts de ciudadanía (Desobediencia).",
        ] {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let summary = tracker.recorder.to_json(&icons, false, None);
        assert_eq!(summary["fights"][0]["devotionPoints"], 5);
        let outside = summary["devotion"].as_array().unwrap();
        assert_eq!(outside.len(), 1);
        assert_eq!(outside[0]["points"], 10);
    }

    #[test]
    fn records_returned_seconds_only_for_a_known_turn_and_includes_zero_seconds() {
        let mut tracker = TurnTracker::new();
        for line in [
            "21:23:45,000 - [Información (combate)] 40 segundos devueltos para el siguiente turno.",
            "21:23:46,000 - [Información (combate)] Personaje lanza el hechizo Talaso.",
            "21:23:47,000 - [Información (combate)] 22 segundos devueltos para el siguiente turno.",
            "21:23:47,020 - [Información (combate)] 22 segundos devueltos para el siguiente turno.",
            "21:23:48,000 - [Fight Log] Personaje casts Talaso.",
            "21:23:49,000 - [Fight Log] 0 seconds carried over to the next turn.",
        ] {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let summary = tracker.recorder.to_json(&icons, false, None);
        assert_eq!(summary["fights"][0]["fighters"][0]["turnPace"], serde_json::json!({"seconds":22,"turns":2}));
    }

    #[test]
    fn tracks_logged_party_members_without_attacks_and_removes_leavers_from_future_fights() {
        let mut tracker = TurnTracker::new();
        for line in [
            "18:00:00,000 - [Información (juego)] Personaje Uno se ha unido al grupo.",
            "18:00:01,000 - [Game Log] Personaje Dos has joined the group.",
            "18:00:02,000 - [Información (combate)] Objetivo: -100 PdV (Fuego)",
            "18:00:03,000 - [Información (juego)] Personaje Uno (cuenta#123) acaba de salir de nuestro mundo.",
            "18:00:04,000 - [FIGHT] End fight",
            "18:00:05,000 - [Información (combate)] Objetivo: -100 PdV (Fuego)",
            "18:00:06,000 - [FIGHT] End fight",
            "18:00:07,000 - [Información (juego)] Ya no formas parte de un grupo.",
            "18:00:08,000 - [Información (combate)] Objetivo: -100 PdV (Fuego)",
        ] {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let summary = tracker.recorder.to_json(&icons, false, None);
        assert_eq!(summary["fights"][2]["party"], serde_json::json!(["Personaje Uno", "Personaje Dos"]));
        assert_eq!(summary["fights"][1]["party"], serde_json::json!(["Personaje Dos"]));
        assert_eq!(summary["fights"][0]["party"], serde_json::json!([]));
    }

    #[test]
    fn tracks_item_use_and_inventory_losses_without_counting_use_as_a_loss() {
        let mut tracker = TurnTracker::new();
        for line in [
            "02:05:28,700 - [Información (combate)] Objetivo: -120 PdV (Fuego)",
            "02:05:28,820 - [Información (juego)] Acabas de utilizar: Semilla de plantala",
            "02:05:31,547 - [Información (juego)] Has perdido 1x Semilla de plantala .",
            "02:05:34,757 - [Información (juego)] Has perdido 1x Semilla de plantala .",
            "02:05:36,000 - [Game Log] You have lost 2x Seed.",
            "02:05:37,000 - [FIGHT] End fight",
            "02:05:38,000 - [Información (juego)] Acabas de utilizar: Bibliotransporte",
        ] {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let summary = tracker.recorder.to_json(&icons, false, None);
        let items = summary["fights"][0]["consumed"].as_array().unwrap();
        assert_eq!(items.len(), 3);
        assert_eq!(items[0]["uses"], 1);
        assert_eq!(items[0]["quantity"], 2);
        assert_eq!(items[1]["quantity"], 2);
        assert_eq!(items[2]["name"], "Bibliotransporte");
        assert_eq!(items[2]["quantity"], 0);
    }

    #[test]
    fn dungeon_badge_marks_the_fight_and_a_missed_read_never_unmarks_it() {
        let mut recorder = super::FightRecorder::default();
        recorder.start(Some("1".into()));
        let id = recorder.current_fight_id().unwrap();
        assert!(!recorder.in_dungeon(id));
        assert!(recorder.set_dungeon(id, true, Some(5)));
        assert!(!recorder.set_dungeon(id, false, None), "covered badge keeps the dungeon");
        assert!(!recorder.set_dungeon(id, true, None), "unread digit keeps the stasis");
        assert!(recorder.in_dungeon(id));
        assert!(!recorder.set_dungeon(999, true, Some(1)));
    }

    /// Replays the real Wakfu log of this PC and lists damage to foes that no ally got.
    /// Run with `cargo test unattributed_damage_on_this_pc -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn unattributed_damage_on_this_pc() {
        use super::*;
        let dir = std::path::PathBuf::from(std::env::var("APPDATA").unwrap())
            .join("zaap").join("gamesLogs").join("wakfu").join("logs");
        let mut tracker = TurnTracker::new();
        let mut missed: std::collections::BTreeMap<String, (u64, u64)> = Default::default();
        let (mut credited, mut lost) = (0u64, 0u64);
        for file in ["wakfu.log.1", "wakfu.log"] {
            let bytes = std::fs::read(dir.join(file)).unwrap_or_default();
            for line in String::from_utf8_lossy(&bytes).lines() {
                let before: u64 = tracker.fight_totals.values().sum();
                tracker.process_raw_line(line);
                let after: u64 = tracker.fight_totals.values().sum();
                if !line.contains("(combate)") { continue; }
                let canon = normalize_line(line);
                let Some(msg) = canon.split("[Information (combat)] ").nth(1) else { continue };
                let Some(c) = super::DAMAGE.captures(msg) else { continue };
                let target = c[1].trim().to_string();
                let amount = super::parse_amount(&c[2]);
                if amount == 0 || tracker.is_ally(&target) { continue; }
                if after > before { credited += amount; continue; }
                lost += amount;
                let owner = tracker.turn.as_ref().map(|t| t.character_name.clone()).unwrap_or_default();
                let key = format!("{} | turno de {} {}", c[3].trim(), owner, if tracker.is_ally(&owner) { "(aliado)" } else { "" });
                let e = missed.entry(key).or_default();
                e.0 += 1; e.1 += amount;
            }
        }
        println!("acreditado {credited}  perdido {lost}");
        let mut rows: Vec<_> = missed.into_iter().collect();
        rows.sort_by(|a, b| b.1 .1.cmp(&a.1 .1));
        for (k, (n, amt)) in rows.into_iter().take(40) { println!("{amt:>8} x{n:<3} {k}"); }
    }

    /// Lists the log lines that open a fight for the HUD. Only Wakfu's fight
    /// start should; any other line leaves the HUD shown outside combat.
    /// Run with `cargo test fight_openers_on_this_pc -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn fight_openers_on_this_pc() {
        use super::*;
        let dir = std::path::PathBuf::from(std::env::var("APPDATA").unwrap())
            .join("zaap").join("gamesLogs").join("wakfu").join("logs");
        let mut tracker = TurnTracker::new();
        let mut openers: std::collections::BTreeMap<String, (u32, String)> = Default::default();
        for file in ["wakfu.log.1", "wakfu.log"] {
            let bytes = std::fs::read(dir.join(file)).unwrap_or_default();
            for line in String::from_utf8_lossy(&bytes).lines() {
                let before = tracker.recorder.hud_activity_state().0;
                tracker.process_raw_line(line);
                if !before && tracker.recorder.hud_activity_state().0 {
                    let canon = normalize_line(line);
                    let key: String = canon.split(" - ").nth(1).unwrap_or(&canon).chars().filter(|c| !c.is_ascii_digit()).take(70).collect();
                    let e = openers.entry(key).or_insert((0, line.chars().take(160).collect()));
                    e.0 += 1;
                }
            }
        }
        println!("en combate al final: {}", tracker.recorder.hud_activity_state().0);
        for (k, (n, sample)) in openers { println!("{n:>4} {k}
       {sample}"); }
    }

    /// Prints who got each damage line between two clock times of the real log.
    /// `ELIO_FROM=22:09:26 ELIO_TO=22:12:10 cargo test trace_attribution_on_this_pc -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn trace_attribution_on_this_pc() {
        use super::*;
        let from = std::env::var("ELIO_FROM").unwrap_or_default();
        let to = std::env::var("ELIO_TO").unwrap_or_else(|_| "99".into());
        let dir = std::path::PathBuf::from(std::env::var("APPDATA").unwrap())
            .join("zaap").join("gamesLogs").join("wakfu").join("logs");
        let mut tracker = TurnTracker::new();
        for file in ["wakfu.log.1", "wakfu.log"] {
            let bytes = std::fs::read(dir.join(file)).unwrap_or_default();
            for line in String::from_utf8_lossy(&bytes).lines() {
                let before = tracker.fight_totals.clone();
                tracker.process_raw_line(line);
                let clock = line.get(6..14).unwrap_or("");
                if clock < from.as_str() || clock > to.as_str() { continue; }
                let owner = tracker.turn.as_ref().map(|t| t.character_name.clone()).unwrap_or("-".into());
                let gained: Vec<String> = tracker.fight_totals.iter()
                    .filter(|(k, v)| before.get(*k).copied().unwrap_or(0) != **v)
                    .map(|(k, v)| format!("{k}+{}", v - before.get(k).copied().unwrap_or(0))).collect();
                let short = line.splitn(2, " - ").nth(1).unwrap_or(line);
                if short.contains("PdV") || short.contains("lanza") || short.contains("devueltos") || !gained.is_empty() {
                    println!("{clock} turno={owner:<12} {:<22} {}", gained.join(","), short.chars().take(90).collect::<String>());
                }
            }
        }
    }

    use super::TurnTracker;
    use crate::combat::icons::IconCatalog;
    use std::path::PathBuf;

    /// Shape of a real Rogue fight (2026-12-08): Detonación lands after "seconds returned",
    /// with no source tag. It must be named after the spell, not "Efectos / DoT".
    #[test]
    fn an_untagged_hit_right_after_the_turn_takes_the_last_spell_name() {
        let mut tracker = TurnTracker::new();
        for line in [
            " INFO 21:51:10,000 - [_FL_] fightId=1 Jefe breed : 4538 [-1] isControlledByAI=true obstacleId : -1",
            " INFO 21:51:10,001 - [_FL_] fightId=1 Pícaro breed : 13 [7] isControlledByAI=false obstacleId : -1",
            " INFO 21:51:15,000 - [Información (combate)] Pícaro lanza el hechizo Detonación.",
            " INFO 21:51:18,000 - [Información (combate)] 12 segundos devueltos para el siguiente turno.",
            " INFO 21:51:19,000 - [Información (combate)] Jefe: -1.147 PdV (agua)",
            " INFO 21:51:20,000 - [Información (combate)] Jefe lanza el hechizo Golpe.",
            " INFO 21:51:21,000 - [Información (combate)] Jefe: -300 PdV (agua)",
        ] {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let json = tracker.recorder.to_json(&icons, false, None);
        let rogue = json["fights"][0]["fighters"]
            .as_array()
            .unwrap()
            .iter()
            .find(|f| f["name"] == "Pícaro")
            .unwrap()
            .clone();
        assert_eq!(rogue["damage"], 1147 + 300);
        let names: Vec<_> = rogue["effects"].as_array().unwrap().iter().map(|e| e["name"].clone()).collect();
        assert!(names.contains(&serde_json::json!("Detonación")), "{names:?}");
        // Once someone else acts, an untagged hit is no longer the tail of that spell.
        assert!(names.contains(&serde_json::json!("Efectos / DoT")), "{names:?}");
    }

    #[test]
    fn attributes_hemofilia_dot_after_turn_end_and_records_enemy_roster() {
        let mut tracker = TurnTracker::new();
        let lines = [
            " INFO 15:23:47,522 - [_FL_] fightId=1600036389 Gorkoko breed : 4641 [-1] isControlledByAI=true obstacleId : -1",
            " INFO 15:23:47,522 - [_FL_] fightId=1600036389 Kokoko breed : 4642 [-2] isControlledByAI=true obstacleId : -1",
            " INFO 15:23:47,523 - [_FL_] fightId=1600036389 Gorkoko breed : 4641 [-3] isControlledByAI=true obstacleId : -1",
            " INFO 15:23:47,527 - [_FL_] fightId=1600036389 Kensra breed : 4 [10363305] isControlledByAI=false obstacleId : -1",
            " INFO 15:23:55,100 - [Información (combate)] Kensra lanza el hechizo Sangría Mortal. (Crítico)",
            " INFO 15:23:55,110 - [Información (combate)] Gorkoko: -4.172 PdV (Fuego)",
            " INFO 15:23:55,120 - [Información (combate)] Gorkoko: +15 Hemofilia (Hemofilia)",
            " INFO 15:23:58,000 - [Información (combate)] 18 segundos devueltos para el siguiente turno.",
            " INFO 15:23:59,000 - [Información (combate)] Gorkoko: -8.946 PdV (Luz) (Hemofilia)",
            " INFO 15:24:10,000 - [Información (juego)] No se ha superado el reto Tsunami.",
        ];
        for line in lines {
            tracker.process_raw_line(line);
        }

        let icons = IconCatalog::load(PathBuf::from("."));
        let json = tracker.recorder.to_json(&icons, false, None);
        let fight = &json["fights"][0];
        assert_eq!(fight["mobCount"], 3);
        assert_eq!(fight["totalDamage"], 4172 + 8946);
        assert_eq!(fight["challenges"][0]["name"], "Tsunami");
        assert_eq!(fight["challenges"][0]["passed"], false);
        let kensra = fight["fighters"]
            .as_array()
            .unwrap()
            .iter()
            .find(|f| f["name"] == "Kensra")
            .unwrap();
        assert_eq!(kensra["damage"], 4172 + 8946);
        assert_eq!(kensra["breedId"], 4);
        // The bleed that ticked after the turn also counts in Turn mode.
        assert_eq!(kensra["lastTurnDamage"], 4172 + 8946);
    }

    /// Real lines from a Sram test (22:09–22:10): Hemofilia shows up as a state right
    /// after Kensra's turn closes and ticks before Kensra plays again, with another
    /// ally (Lordz Yuca) in the fight. It must go to Kensra's previous turn, as indirect.
    #[test]
    fn hemofilia_after_the_turn_goes_to_the_sram_previous_turn() {
        let mut tracker = TurnTracker::new();
        let lines = [
            " INFO 22:09:26,619 - [_FL_] fightId=1552035003 Saco de Papas breed : 2335 [-1] isControlledByAI=true obstacleId : -1",
            " INFO 22:09:26,622 - [_FL_] fightId=1552035003 Lordz Yuca breed : 9 [7133356] isControlledByAI=false obstacleId : -1",
            " INFO 22:09:27,325 - [_FL_] fightId=1552035003 Kensra breed : 4 [10363305] isControlledByAI=false obstacleId : -1",
            " INFO 22:09:38,920 - [Información (combate)] Kensra lanza el hechizo Primer Sangrado. (Crítico)",
            " INFO 22:09:39,422 - [Información (combate)] Saco de Papas: Hemorragia (+10 niv.)",
            " INFO 22:09:39,424 - [Información (combate)] Saco de Papas: -2.828 PdV  (fuego)",
            " INFO 22:09:40,000 - [Información (combate)] Saco de Papas: -500 PdV  (fuego) (Experto en Golpes Críticos)",
            " INFO 22:10:09,471 - [Información (combate)] 33 segundos devueltos para el siguiente turno.",
            " INFO 22:10:09,668 - [Información (combate)] Saco de Papas: Hemofilia (Niv. 159)",
            " INFO 22:10:10,000 - [Información (combate)] Lordz Yuca lanza el hechizo Flecha Explosiva.",
            " INFO 22:10:10,100 - [Información (combate)] Saco de Papas: -1.000 PdV  (fuego)",
            " INFO 22:10:10,200 - [Información (combate)] Saco de Papas: -700 PdV  (luz) (Fuego) (Hemofilia)",
            " INFO 22:10:11,551 - [Información (combate)] 103 segundos devueltos para el siguiente turno.",
            " INFO 22:10:11,756 - [Información (combate)] Saco de Papas: -6.427 PdV  (luz) (Fuego) (Hemofilia)",
            " INFO 22:10:11,952 - [Información (combate)] Kensra lanza el hechizo Réplica de Sangría Mortal. (Crítico)",
            " INFO 22:10:13,055 - [Información (combate)] Saco de Papas: -4.218 PdV  (fuego)",
        ];
        for line in lines {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let json = tracker.recorder.to_json(&icons, false, None);
        let fighters = json["fights"][0]["fighters"].as_array().unwrap().clone();
        let get = |n: &str| fighters.iter().find(|f| f["name"] == n).unwrap().clone();
        let kensra = get("Kensra");
        let lordz = get("Lordz Yuca");
        // Previous turn: 2.828 direct; 500 passive + 700 + 6.427 Hemofilia indirect.
        assert_eq!(kensra["prevTurnDirect"], 2828);
        assert_eq!(kensra["prevTurnIndirect"], 500 + 700 + 6427);
        assert_eq!(kensra["prevTurnDamage"], 2828 + 500 + 700 + 6427);
        assert_eq!(kensra["lastTurnDamage"], 4218);
        assert_eq!(kensra["damage"], 2828 + 500 + 700 + 6427 + 4218);
        // Lordz only keeps his own arrow.
        assert_eq!(lordz["damage"], 1000);
    }

    /// Real lines (22:32): an Ocra beacon placed with its own spell hits when the
    /// Ocra casts another arrow. The arrow is direct, the beacon indirect.
    #[test]
    fn ocra_beacon_hits_are_indirect() {
        let mut tracker = TurnTracker::new();
        let lines = [
            " INFO 22:31:00,000 - [_FL_] fightId=1552035119 Saco de Papas breed : 2335 [-1] isControlledByAI=true obstacleId : -1",
            " INFO 22:31:00,001 - [_FL_] fightId=1552035119 Lordz Yuca breed : 9 [7133356] isControlledByAI=false obstacleId : -1",
            " INFO 22:32:01,000 - [Información (combate)] Lordz Yuca lanza el hechizo Baliza de Contacto.",
            " INFO 22:32:08,000 - [Información (combate)] Lordz Yuca lanza el hechizo Flecha Flamígera. (Crítico)",
            " INFO 22:32:09,000 - [Información (combate)] Saco de Papas: -22.014 PdV (fuego)",
            " INFO 22:32:09,100 - [Información (combate)] Saco de Papas: -7.769 PdV (fuego) (Baliza de Contacto)",
        ];
        for line in lines {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let json = tracker.recorder.to_json(&icons, false, None);
        let lordz = json["fights"][0]["fighters"].as_array().unwrap().iter()
            .find(|f| f["name"] == "Lordz Yuca").unwrap().clone();
        assert_eq!(lordz["lastTurnDirect"], 22014);
        assert_eq!(lordz["lastTurnIndirect"], 7769);
        assert_eq!(lordz["lastTurnDamage"], 22014 + 7769);
    }

    /// Real lines: passives on the Ocra, a state on the dummy, and a state ending.
    #[test]
    fn tracks_states_and_passive_activations() {
        let mut tracker = TurnTracker::new();
        let lines = [
            " INFO 22:31:00,000 - [_FL_] fightId=1552035119 Saco de Papas breed : 2335 [-1] isControlledByAI=true obstacleId : -1",
            " INFO 22:31:00,001 - [_FL_] fightId=1552035119 Lordz Yuca breed : 9 [7133356] isControlledByAI=false obstacleId : -1",
            " INFO 22:31:01,000 - [Información (combate)] Lordz Yuca: 30% de daños infligidos (Esquivo)",
            " INFO 22:31:01,100 - [Información (combate)] Lordz Yuca: 1% de golpe crítico (Influjo lento)",
            " INFO 22:31:02,000 - [Información (combate)] Lordz Yuca lanza el hechizo Baliza de Contacto.",
            " INFO 22:31:02,100 - [Información (combate)] Lordz Yuca: Baliza Afilada (+1 niv.)",
            " INFO 22:31:03,000 - [Información (combate)] Lordz Yuca lanza el hechizo Flecha Flamígera. (Crítico)",
            " INFO 22:31:03,100 - [Información (combate)] Saco de Papas: -11.637 PdV (fuego)",
            " INFO 22:31:03,200 - [Información (combate)] Saco de Papas: Escaldado (Niv. 3)",
            " INFO 22:31:03,300 - [Información (combate)] Saco de Papas: -4.107 PdV (fuego) (Baliza de Contacto)",
            " INFO 22:31:04,000 - [Información (combate)] Lordz Yuca: Afiladura (+40 niv.) (Esquivo)",
            " INFO 22:31:05,000 - [Información (combate)] Lordz Yuca: ya no se encuentra bajo el estado 'Baliza Afilada'",
            " INFO 22:31:05,100 - [Información (combate)] Saco de Papas: -40 resistencia elemental (Murmullos de debilitamiento)",
            " INFO 22:31:05,200 - [Información (combate)] Saco de Papas: -50 de resistencia por la espalda",
            " INFO 22:31:05,300 - [Información (combate)] Lordz Yuca: 100 Resistencia elemental",
        ];
        for line in lines {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let json = tracker.recorder.to_json(&icons, false, None);
        let fight = &json["fights"][0];
        let states: Vec<String> = fight["states"].as_array().unwrap().iter()
            .map(|s| format!("{}:{}:{}", s["fighter"].as_str().unwrap(), s["name"].as_str().unwrap(), s["level"])).collect();
        assert_eq!(states, ["Saco de Papas:Escaldado:3", "Lordz Yuca:Afiladura:40"]);
        let changes = fight["resistChanges"].as_array().unwrap();
        assert_eq!(changes.len(), 1, "only the foe's elemental change: {changes:?}");
        assert_eq!((changes[0]["element"].as_str(), changes[0]["amount"].as_i64()), (Some("all"), Some(-40)));
        let lordz = fight["fighters"].as_array().unwrap().iter().find(|f| f["name"] == "Lordz Yuca").unwrap().clone();
        let effect = |n: &str| lordz["effects"].as_array().unwrap().iter().find(|e| e["name"] == n).cloned().unwrap();
        assert_eq!(effect("Esquivo")["count"], 2);
        assert_eq!(effect("Influjo lento")["count"], 1);
        assert_eq!(effect("Baliza de Contacto")["count"], 1);
        assert_eq!(effect("Baliza de Contacto")["damage"], 4107);
        assert_eq!(tracker.recorder.foe_damage("Saco de Papas"), 11_637 + 4_107);
        // The state's giver is learned for its icon: from the line, or the last spell cast.
        let learned = tracker.recorder.take_learned_state_spells();
        assert!(learned.contains(&("Baliza Afilada".to_string(), "Baliza de Contacto".to_string())));
        assert!(learned.contains(&("Afiladura".to_string(), "Esquivo".to_string())));
    }

    #[test]
    fn deduplicates_multiclient_identical_combat_lines() {
        let mut tracker = TurnTracker::new();
        let lines = [
            " INFO 16:00:00,100 - [_FL_] fightId=99 Kensra breed : 4 [1] isControlledByAI=false",
            " INFO 16:00:00,100 - [_FL_] fightId=99 Jalató breed : 550 [-1] isControlledByAI=true",
            " INFO 16:00:01,000 - [Información (combate)] Kensra lanza el hechizo Estafa.",
            " INFO 16:00:01,010 - [Información (combate)] Kensra lanza el hechizo Estafa.",
            " INFO 16:00:01,020 - [Información (combate)] Jalató: -1.000 PdV (Aire)",
            " INFO 16:00:01,030 - [Información (combate)] Jalató: -1.000 PdV (Aire)",
        ];
        for line in lines {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let json = tracker.recorder.to_json(&icons, false, None);
        assert_eq!(json["fights"][0]["totalDamage"], 1000);
    }

    #[test]
    fn infers_ally_when_log_rotated_mid_breach_without_initial_ally_join_line() {
        let mut tracker = TurnTracker::new();
        let lines = [
            " INFO 16:12:00,100 - [_FL_] fightId=777 Kokoloso breed : 3860 [-1] isControlledByAI=true",
            " INFO 16:12:02,000 - [Información (combate)] Lena Atreides lanza el hechizo Talaso.",
            " INFO 16:12:02,050 - [Información (combate)] Kokoloso: -15.400 PdV (Agua)",
        ];
        for line in lines {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let json = tracker.recorder.to_json(&icons, false, None);
        assert_eq!(json["fights"][0]["totalDamage"], 15400);
        let lena = json["fights"][0]["fighters"]
            .as_array()
            .unwrap()
            .iter()
            .find(|f| f["name"] == "Lena Atreides")
            .unwrap();
        assert_eq!(lena["isAlly"], true);
        assert_eq!(lena["damage"], 15400);
    }

    #[test]
    fn a_failed_challenge_remembers_whose_turn_it_was() {
        let mut tracker = TurnTracker::new();
        for line in [
            " INFO 19:04:40,000 - [_FL_] fightId=901 Belicron breed : 20 [1] isControlledByAI=false",
            " INFO 19:04:40,010 - [_FL_] fightId=901 Mekabra breed : 4921 [-1] isControlledByAI=true",
            " INFO 19:04:45,000 - [Información (combate)] Belicron lanza el hechizo Aquilón.",
            " INFO 19:04:46,014 - [Información (combate)] Belicron: es empujado 5 casillas",
            " INFO 19:04:48,539 - [Información (juego)] No se ha superado el reto Nómada.",
            " INFO 19:04:50,000 - [Información (juego)] Se ha superado el reto Arquero.",
        ] {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let json = tracker.recorder.to_json(&icons, false, None);
        let challenges = json["fights"][0]["challenges"].as_array().unwrap();
        let nomada = challenges.iter().find(|c| c["name"] == "Nómada").unwrap();
        assert_eq!(nomada["passed"], false);
        assert_eq!(nomada["turnOf"], "Belicron");
        assert_eq!(nomada["spell"], "Aquilón");
        assert_eq!(nomada["allyTurn"], true);
        let arquero = challenges.iter().find(|c| c["name"] == "Arquero").unwrap();
        assert!(arquero["turnOf"].is_null());
    }

    /// Real shape (2026-12-08, Riktus de Élite): the badge read missed the dungeon, but the
    /// boss dropped its chest. The chest marks the fight as a dungeon and names it.
    #[test]
    fn a_dungeon_chest_in_the_loot_marks_and_names_the_dungeon() {
        let mut tracker = TurnTracker::new();
        for line in [
            " INFO 22:18:00,100 - [_FL_] fightId=901 Pícaro breed : 13 [1] isControlledByAI=false",
            " INFO 22:18:00,110 - [_FL_] fightId=901 Jefe breed : 4538 [-1] isControlledByAI=true",
            " INFO 22:18:10,000 - [Información (combate)] Jefe: -1.000 PdV (Agua)",
            " INFO 22:19:27,900 - [Información (combate)] Combate terminado, haz clic aquí para abrir la pantalla de fin de combate.",
            " INFO 22:19:28,106 - [Información (juego)] Has recogido 4x Cofre de la Mazmorra Riktus de Élite .",
            " INFO 22:19:28,114 - [Información (juego)] Has recogido 4x Ficha exquisita .",
        ] {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let json = tracker.recorder.to_json(&icons, false, None);
        assert_eq!(
            json["fights"][0]["dungeon"],
            serde_json::json!({"inDungeon": true, "stasis": null, "name": "Riktus de Élite"})
        );
        // A later "no badge" read from the screen does not undo it.
        tracker.recorder.set_dungeon(901, false, None);
        let json = tracker.recorder.to_json(&icons, false, None);
        assert_eq!(json["fights"][0]["dungeon"]["inDungeon"], true);
    }

    #[test]
    fn chest_names_are_read_in_spanish_french_and_english() {
        use super::super::fight_recap::dungeon_of_chest;
        assert_eq!(dungeon_of_chest("Cofre de la Mazmorra Riktus de Élite").as_deref(), Some("Riktus de Élite"));
        assert_eq!(dungeon_of_chest("Coffre du donjon Bouftou").as_deref(), Some("Bouftou"));
        assert_eq!(dungeon_of_chest("Gobball Dungeon Chest").as_deref(), Some("Gobball"));
        assert_eq!(dungeon_of_chest("Cofre de madera"), None);
    }

    #[test]
    fn the_farming_session_adds_job_xp_kamas_and_gathering_outside_fights() {
        let mut tracker = TurnTracker::new();
        let lines = [
            " INFO 16:00:00,000 - [Información (juego)] Peletero: +120 puntos de XP.  Próximo nivel en: 1.500.",
            " INFO 16:05:00,000 - [Información (juego)] Has recogido 4x Piel de gerbilinda .",
            " INFO 16:10:00,000 - [Información (juego)] Has ganado 7 kamas.",
            " INFO 16:20:00,000 - [Información (juego)] Has perdido 2.000 kamas.",
            " INFO 16:20:01,000 - [Información (juego)] Has perdido 2x Kamas de chocolate de Nawidad .",
            " INFO 16:30:00,000 - [Información (juego)] Peletero: +80 puntos de XP.  Próximo nivel en: 1.420.",
            // The game says "+1 nivel" itself; the next "missing" value is smaller, so only that word tells.
            " INFO 16:31:00,000 - [Información (juego)] Peletero: +1.400 puntos de XP.  +1 nivel. Próximo nivel en: 900.",
        ];
        for line in lines {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let session = &tracker.recorder.to_json(&icons, false, None)["session"];
        assert_eq!(session["elapsedMs"], 31 * 60 * 1000);
        assert_eq!(session["kamasWon"], 7);
        assert_eq!(session["kamasLost"], 2000, "lost chocolate kamas are an item, not kamas");
        assert_eq!(session["jobs"][0]["name"], "Peletero");
        assert_eq!(session["jobs"][0]["xp"], 1600);
        assert_eq!(session["jobs"][0]["toNext"], 900);
        assert_eq!(session["jobs"][0]["levels"], 1);
        assert_eq!(session["jobLevelUps"][0]["job"], "Peletero");
        assert_eq!(session["jobLevelUps"][0]["levels"], 1);
        assert_eq!(session["jobLevelUps"].as_array().map(Vec::len), Some(1));
        assert_eq!(session["items"][0]["name"], "Piel de gerbilinda");
        assert_eq!(session["items"][0]["quantity"], 4);
        assert!(tracker.recorder.current_fight_id().is_none(), "job XP does not open a fight");
    }

    #[test]
    fn reads_level_reached_xp_to_next_and_breaking_without_stealing_fight_loot() {
        let mut tracker = TurnTracker::new();
        let lines = [
            " INFO 01:38:00,100 - [_FL_] fightId=900 Belicron breed : 20 [1] isControlledByAI=false",
            " INFO 01:38:00,110 - [_FL_] fightId=900 Jalató breed : 4921 [-1] isControlledByAI=true",
            " INFO 01:38:10,000 - [Información (combate)] Jalató: -1.000 PdV (Agua)",
            " INFO 01:38:54,837 - [Información (combate)] Belicron: +41.075.029 puntos de XP.  +1 nivel. Próximo nivel en: 70.511.423.",
            " INFO 01:38:54,840 - [Información (juego)] Belicron ha ganado un nivel, (total: 31)",
            " INFO 01:38:54,900 - [Información (combate)] Combate terminado, haz clic aquí para abrir la pantalla de fin de combate.",
            " INFO 01:38:55,000 - [Información (juego)] Has recogido 3x Piel de jalató .",
            // Breaking right after the fight, inside the late-loot window.
            " INFO 01:38:56,260 - [Información (juego)] Has recogido 6x Esquirlas .",
            " INFO 01:38:56,260 - [Información (juego)] Tienes 2 nuevos objetos en espera: Polvo.",
            " INFO 01:38:56,261 - [Información (juego)] Has destruido 5 objetos y has conseguido 8 recursos",
        ];
        for line in lines {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let json = tracker.recorder.to_json(&icons, false, None);
        let fight = &json["fights"][0];
        let belicron = fight["fighters"].as_array().unwrap().iter().find(|f| f["name"] == "Belicron").unwrap();
        assert_eq!(belicron["levelsGained"], 1);
        assert_eq!(belicron["level"], 31);
        assert_eq!(belicron["xpToNext"], 70_511_423u64);
        let loot: Vec<String> = fight["loot"].as_array().unwrap().iter().map(|i| i["name"].as_str().unwrap().to_string()).collect();
        assert_eq!(loot, vec!["Piel de jalató".to_string()], "breaking results are not fight loot");
        let breaks = json["breaks"].as_array().unwrap();
        assert_eq!(breaks.len(), 1);
        assert_eq!(breaks[0]["objects"], 5);
        assert_eq!(breaks[0]["resources"], 8);
        let total: u64 = breaks[0]["items"].as_array().unwrap().iter().map(|i| i["quantity"].as_u64().unwrap()).sum();
        assert_eq!(total, 8);
    }

    #[test]
    fn tracks_kills_xp_levels_and_spell_descriptions() {
        let mut tracker = TurnTracker::new();
        let lines = [
            " INFO 16:37:00,100 - [_FL_] fightId=888 Kensra breed : 4 [1] isControlledByAI=false",
            " INFO 16:37:00,110 - [_FL_] fightId=888 Patator breed : 4921 [-1] isControlledByAI=true",
            " INFO 16:37:01,000 - [Información (combate)] Kensra lanza el hechizo Ataque Letal. (Crítico)",
            " INFO 16:37:01,050 - [Información (combate)] Patator: -12.000 PdV (Agua)",
            " INFO 16:37:01,100 - [Información (combate)] ¡Patator está fuera de combate!",
            " INFO 16:38:03,557 - [Información (combate)] Kensra: +4.062.353.781 puntos de XP.  +4 nivel. Próximo nivel en: 942.676.228.",
        ];
        for line in lines {
            tracker.process_raw_line(line);
        }
        let icons = IconCatalog::load(PathBuf::from("."));
        let json = tracker.recorder.to_json(&icons, false, None);
        let fight = &json["fights"][0];
        assert_eq!(fight["kills"], 1);
        assert_eq!(fight["totalXp"], 4_062_353_781u64);
        let kensra = fight["fighters"]
            .as_array()
            .unwrap()
            .iter()
            .find(|f| f["name"] == "Kensra")
            .unwrap();
        assert_eq!(kensra["kills"], 1);
        assert_eq!(kensra["levelsGained"], 4);
        assert_eq!(kensra["lastTurnDamage"], 12000);
        let desc = kensra["turns"][0]["spells"][0]["description"].as_str().unwrap_or("");
        assert!(desc.contains("Punto Débil"), "unexpected desc: {desc}");
    }

    #[test]
    fn with_wakfu_log_stalled_the_allies_of_saved_fights_are_allies_again() {
        let mut tracker = TurnTracker::new();
        // A normal fight first: wakfu.log says who is an ally.
        for line in [
            " INFO 10:00:00,100 - [_FL_] fightId=700 Belicron breed : 20 [1] isControlledByAI=false",
            " INFO 10:00:00,110 - [_FL_] fightId=700 Jalató breed : 4921 [-1] isControlledByAI=true",
            " INFO 10:00:05,000 - [Información (combate)] Jalató: -1.000 PdV (Agua)",
            " INFO 10:00:09,900 - [Información (combate)] Combate terminado, haz clic aquí para abrir la pantalla de fin de combate.",
        ] {
            tracker.process_raw_line(line);
        }
        // Then wakfu.log stops: only the chat arrives, with no fighter list.
        for line in [
            " INFO 10:05:01,000 - [Información (combate)] Belicron lanza el hechizo Ataque Letal.",
            " INFO 10:05:01,050 - [Información (combate)] Patator: -2.000 PdV (Agua)",
        ] {
            tracker.process_raw_line(line);
        }
        assert!(tracker.is_ally("Belicron"), "remembered from the saved fight");
        assert!(!tracker.is_ally("Patator"), "a monster never seen as an ally stays an enemy");
        tracker.process_raw_line(" INFO 10:05:30,000 - [Información (combate)] Combate terminado, haz clic aquí para abrir la pantalla de fin de combate.");
        let icons = IconCatalog::load(PathBuf::from("."));
        let json = tracker.recorder.to_json(&icons, false, None);
        let fights = json["fights"].as_array().unwrap();
        assert_eq!(fights.len(), 2, "the chat-only fight is saved too");
        for fight in fights {
            let belicron = fight["fighters"].as_array().unwrap().iter().find(|f| f["name"] == "Belicron").unwrap();
            assert_eq!(belicron["isAlly"], true, "both fights show Belicron on the allies' side");
        }
    }
}
