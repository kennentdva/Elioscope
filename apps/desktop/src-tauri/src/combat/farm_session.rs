//! Farming session: kamas, character and job XP and gathered items since the
//! player started playing, so the app can show "per hour" rates and the time
//! left to the next level. Fed from the same log lines as the fight recap.

use serde_json::{Value, json};

use super::saved_fights::now_ms;

const DAY_MS: i64 = 86_400_000;
/// A pause longer than this (log clock) starts a new session on its own.
pub const SESSION_GAP_MS: i64 = 30 * 60 * 1000;
const MAX_ITEMS: usize = 200;
/// Rates over less than this swing too much to show.
const MIN_RATE_MS: i64 = 5 * 60 * 1000;
const HOUR_MS: f64 = 3_600_000.0;

#[derive(Default, Clone)]
struct Progress {
    name: String,
    xp: u64,
    levels: u32,
    /// XP still missing for the next level, as the game last said.
    to_next: Option<u64>,
}

#[derive(Default)]
pub struct FarmSession {
    /// Log clock (ms since midnight) of the first and last event.
    started_clock: Option<i64>,
    last_clock: Option<i64>,
    /// Time played, summed between events so midnight does not break it.
    elapsed_ms: i64,
    kamas_won: u64,
    kamas_lost: u64,
    fights: u32,
    characters: Vec<Progress>,
    jobs: Vec<Progress>,
    items: Vec<(String, u64)>,
    /// Wall clock of the last event, to know if the player is still farming.
    last_event_ms: Option<i64>,
    /// Job level ups (job, log clock, levels) so the web raises the saved job levels once each.
    job_level_ups: Vec<(String, i64, u32)>,
}

/// Enough for a long session; the web reads them every few seconds.
const MAX_LEVEL_UPS: usize = 20;

impl FarmSession {
    /// Moves the session clock to a new event. A long pause starts over.
    fn tick(&mut self, clock: Option<i64>) {
        let Some(now) = clock else {
            return;
        };
        if let Some(last) = self.last_clock {
            let mut delta = now - last;
            if delta < 0 {
                delta += DAY_MS;
            }
            if delta > SESSION_GAP_MS {
                *self = FarmSession::default();
                self.started_clock = Some(now);
            } else {
                self.elapsed_ms += delta;
            }
        } else {
            self.started_clock = Some(now);
        }
        self.last_clock = Some(now);
        self.last_event_ms = Some(now_ms());
    }

    /// Something happened in the last 30 minutes (wall clock).
    pub fn is_active(&self, now: i64) -> bool {
        self.last_event_ms.is_some_and(|at| now.saturating_sub(at) <= SESSION_GAP_MS)
    }

    fn per_hour(&self, value: f64) -> Option<f64> {
        (self.elapsed_ms >= MIN_RATE_MS && value > 0.0).then(|| value * HOUR_MS / self.elapsed_ms as f64)
    }

    /// The few numbers the HUD shows while farming, already worked out.
    pub fn hud_json(&self) -> Value {
        let net = self.kamas_won as i64 - self.kamas_lost as i64;
        let mut lines: Vec<&Progress> = self.characters.iter().chain(self.jobs.iter()).filter(|p| p.xp > 0).collect();
        lines.sort_by(|a, b| b.xp.cmp(&a.xp));
        let lines: Vec<Value> = lines.iter().take(3).map(|p| {
            let rate = self.per_hour(p.xp as f64);
            let ttl_min = rate.zip(p.to_next).filter(|(_, left)| *left > 0).map(|(r, left)| (left as f64 / r * 60.0).round() as u64);
            json!({
                "name": p.name,
                "job": self.jobs.iter().any(|j| j.name == p.name),
                "xpPerHour": rate.map(|r| r.round() as u64),
                "levels": p.levels,
                "ttlMin": ttl_min,
            })
        }).collect();
        json!({
            "minutes": self.elapsed_ms / 60_000,
            "kamasNet": net,
            "kamasPerHour": self.per_hour(net.max(0) as f64).map(|r| r.round() as u64),
            "fights": self.fights,
            "items": self.items.iter().map(|(_, q)| q).sum::<u64>(),
            "lines": lines,
        })
    }

    pub fn reset(&mut self) {
        *self = FarmSession::default();
    }

    pub fn kamas_won(&mut self, clock: Option<i64>, amount: u64) {
        self.tick(clock);
        self.kamas_won = self.kamas_won.saturating_add(amount);
    }

    pub fn kamas_lost(&mut self, clock: Option<i64>, amount: u64) {
        self.tick(clock);
        self.kamas_lost = self.kamas_lost.saturating_add(amount);
    }

    pub fn fight_done(&mut self, clock: Option<i64>) {
        self.tick(clock);
        self.fights = self.fights.saturating_add(1);
    }

    pub fn character_xp(&mut self, clock: Option<i64>, name: &str, xp: u64, levels: u32, to_next: Option<u64>) {
        self.tick(clock);
        add_progress(&mut self.characters, name, xp, levels, to_next);
    }

    /// `levels` is the "+1 nivel" of the line when the game wrote it.
    pub fn job_xp(&mut self, clock: Option<i64>, job: &str, xp: u64, levels: Option<u32>, to_next: Option<u64>) {
        self.tick(clock);
        // Without "+N nivel", a bigger "missing" value than last time also means a level up.
        let guessed = self
            .jobs
            .iter()
            .find(|p| p.name == job)
            .and_then(|p| p.to_next)
            .zip(to_next)
            .is_some_and(|(before, now)| now > before);
        let levels = levels.unwrap_or(u32::from(guessed));
        add_progress(&mut self.jobs, job, xp, levels, to_next);
        if let (Some(at), true) = (clock, levels > 0) {
            if self.job_level_ups.len() >= MAX_LEVEL_UPS {
                self.job_level_ups.remove(0);
            }
            self.job_level_ups.push((job.to_string(), at, levels));
        }
    }

    pub fn item(&mut self, clock: Option<i64>, name: &str, quantity: u64) {
        self.tick(clock);
        if let Some((_, q)) = self.items.iter_mut().find(|(n, _)| n == name) {
            *q = q.saturating_add(quantity);
        } else if self.items.len() < MAX_ITEMS {
            self.items.push((name.to_string(), quantity));
        }
    }

    pub fn to_json(&self) -> Value {
        let progress = |list: &[Progress]| {
            let mut list = list.to_vec();
            list.sort_by(|a, b| b.xp.cmp(&a.xp));
            list.iter()
                .map(|p| json!({ "name": p.name, "xp": p.xp, "levels": p.levels, "toNext": p.to_next }))
                .collect::<Vec<_>>()
        };
        let mut items = self.items.clone();
        items.sort_by(|a, b| b.1.cmp(&a.1));
        json!({
            "startedClock": self.started_clock,
            "lastClock": self.last_clock,
            "elapsedMs": self.elapsed_ms,
            "kamasWon": self.kamas_won,
            "kamasLost": self.kamas_lost,
            "fights": self.fights,
            "characters": progress(&self.characters),
            "jobs": progress(&self.jobs),
            "items": items.iter().map(|(name, quantity)| json!({ "name": name, "quantity": quantity })).collect::<Vec<_>>(),
            "jobLevelUps": self.job_level_ups.iter()
                .map(|(job, clock, levels)| json!({ "job": job, "clock": clock, "levels": levels }))
                .collect::<Vec<_>>(),
        })
    }
}

fn add_progress(list: &mut Vec<Progress>, name: &str, xp: u64, levels: u32, to_next: Option<u64>) {
    let index = match list.iter().position(|p| p.name == name) {
        Some(index) => index,
        None => {
            list.push(Progress { name: name.to_string(), ..Default::default() });
            list.len() - 1
        }
    };
    let entry = &mut list[index];
    entry.xp = entry.xp.saturating_add(xp);
    entry.levels = entry.levels.saturating_add(levels);
    if to_next.is_some() {
        entry.to_next = to_next;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const H: i64 = 3_600_000;

    #[test]
    fn sums_across_midnight_and_restarts_after_a_long_pause() {
        let mut s = FarmSession::default();
        s.kamas_won(Some(DAY_MS - 10 * 60_000), 100);
        s.kamas_won(Some(5 * 60_000), 50); // 15 min later, past midnight
        let v = s.to_json();
        assert_eq!(v["kamasWon"], 150);
        assert_eq!(v["elapsedMs"], 15 * 60_000);
        s.kamas_won(Some(H), 7); // 55 min pause: new session
        let v = s.to_json();
        assert_eq!(v["kamasWon"], 7);
        assert_eq!(v["elapsedMs"], 0);
    }

    #[test]
    fn the_hud_line_gives_rates_and_time_to_level_after_five_minutes() {
        let mut s = FarmSession::default();
        s.job_xp(Some(0), "Peletero", 100, None, Some(1000));
        assert_eq!(s.hud_json()["lines"][0]["xpPerHour"], Value::Null, "too early for a rate");
        s.kamas_won(Some(30 * 60_000), 500);
        s.job_xp(Some(30 * 60_000), "Peletero", 100, None, Some(900));
        let hud = s.hud_json();
        assert_eq!(hud["minutes"], 30);
        assert_eq!(hud["kamasPerHour"], 1000);
        assert_eq!(hud["lines"][0]["xpPerHour"], 400);
        assert_eq!(hud["lines"][0]["ttlMin"], 135, "900 XP at 400/h");
        assert_eq!(hud["lines"][0]["job"], true);
        assert!(s.is_active(now_ms()));
    }

    #[test]
    fn job_level_up_is_seen_when_the_missing_xp_grows() {
        let mut s = FarmSession::default();
        s.job_xp(Some(0), "Peletero", 40, None, Some(100));
        s.job_xp(Some(1000), "Peletero", 40, None, Some(60));
        s.job_xp(Some(2000), "Peletero", 80, None, Some(900));
        let v = s.to_json();
        assert_eq!(v["jobs"][0]["xp"], 160);
        assert_eq!(v["jobs"][0]["levels"], 1);
        assert_eq!(v["jobs"][0]["toNext"], 900);
    }
}
