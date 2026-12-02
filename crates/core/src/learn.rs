//! Learning: cards on topics and when to repeat them (spaced repetition).

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// A card the user (or an assistant) wrote for a topic. Cards derived from
/// the map itself (the topic's note, its subtopics, highlighted text) are
/// not stored; see the session's `study_cards`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Card {
    /// Unique within the topic.
    pub id: String,
    /// Question; for a gap text the sentence with `==gaps==` marked.
    pub front: String,
    /// Answer; empty for a gap text.
    #[serde(default)]
    pub back: String,
    /// Suggested by an assistant and not yet accepted: shown for review, not asked.
    #[serde(default)]
    pub proposed: bool,
}

/// How well a card was known at a repetition.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum Grade {
    Again,
    Hard,
    Good,
    Easy,
}

/// Repetition state of one card.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Review {
    /// Next repetition, `YYYY-MM-DD`.
    pub due: String,
    /// Days between the last repetition and `due`.
    pub interval: f64,
    /// Growth factor of the interval, 1.3 to 3.0.
    pub ease: f64,
    /// Successful repetitions in a row.
    pub reps: u32,
    /// How often the card was forgotten.
    pub lapses: u32,
    /// Day of the last repetition.
    pub last: String,
}

pub const START_EASE: f64 = 2.5;
const MIN_EASE: f64 = 1.3;
const MAX_EASE: f64 = 3.0;

/// Days since 1970-01-01 for a `YYYY-MM-DD` date (proleptic Gregorian).
pub fn day_number(date: &str) -> Option<i64> {
    let mut parts = date.split('-');
    let (y, m, d): (i64, i64, i64) = (
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
    );
    if parts.next().is_some() || !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y.rem_euclid(400);
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146_097 + doe - 719_468)
}

pub fn date_of(day: i64) -> String {
    let z = day + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{y:04}-{m:02}-{d:02}")
}

/// The state after rating a card today. Forgotten cards come back the same
/// day; known ones after growing intervals (1 day, 3 days, then × ease).
pub fn rate(previous: Option<&Review>, grade: Grade, today: &str) -> Option<Review> {
    let now = day_number(today)?;
    let (interval, ease, reps, lapses) = previous.map_or((0.0, START_EASE, 0, 0), |r| {
        (r.interval, r.ease, r.reps, r.lapses)
    });
    let (interval, ease, reps, lapses) = match grade {
        Grade::Again => (0.0, ease - 0.2, 0, lapses + u32::from(previous.is_some())),
        Grade::Hard => (
            if reps == 0 {
                1.0
            } else {
                (interval * 1.2).max(interval + 1.0)
            },
            ease - 0.15,
            reps + 1,
            lapses,
        ),
        Grade::Good => (
            match reps {
                0 => 1.0,
                1 => 3.0,
                _ => (interval * ease).max(interval + 1.0),
            },
            ease,
            reps + 1,
            lapses,
        ),
        Grade::Easy => (
            if reps == 0 {
                4.0
            } else {
                (interval * ease * 1.3).max(interval + 2.0)
            },
            ease + 0.15,
            reps + 1,
            lapses,
        ),
    };
    let interval = interval.round().min(3650.0);
    Some(Review {
        due: date_of(now + interval as i64),
        interval,
        ease: ease.clamp(MIN_EASE, MAX_EASE),
        reps,
        lapses,
        last: today.to_string(),
    })
}

/// How well a topic is known, from the states of its cards.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum Mastery {
    /// Never asked.
    New,
    /// Forgotten recently or still at short intervals.
    Shaky,
    /// Known at intervals of a week or more.
    Learning,
    /// Known at intervals of three weeks or more.
    Solid,
}

pub fn mastery(review: Option<&Review>) -> Mastery {
    match review {
        None => Mastery::New,
        Some(r) if r.reps == 0 || r.interval < 7.0 => Mastery::Shaky,
        Some(r) if r.interval < 21.0 => Mastery::Learning,
        Some(_) => Mastery::Solid,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_round_trip_also_over_leap_days() {
        for d in [
            "1970-01-01",
            "2024-02-29",
            "2026-12-31",
            "2027-01-01",
            "2100-03-01",
        ] {
            assert_eq!(date_of(day_number(d).unwrap()), d);
        }
        assert_eq!(day_number("1970-01-01"), Some(0));
        assert_eq!(date_of(day_number("2024-02-28").unwrap() + 2), "2024-03-01");
        assert_eq!(day_number("2026-13-01"), None);
        assert_eq!(day_number("heute"), None);
    }

    #[test]
    fn intervals_grow_when_known_and_restart_when_forgotten() {
        let today = "2026-12-02";
        let r1 = rate(None, Grade::Good, today).unwrap();
        assert_eq!(
            (r1.due.as_str(), r1.interval, r1.reps),
            ("2026-12-03", 1.0, 1)
        );
        let r2 = rate(Some(&r1), Grade::Good, "2026-12-03").unwrap();
        assert_eq!((r2.due.as_str(), r2.interval), ("2026-12-06", 3.0));
        let r3 = rate(Some(&r2), Grade::Good, "2026-12-06").unwrap();
        assert_eq!(r3.interval, 8.0, "3 days × ease 2.5, rounded");
        assert_eq!(mastery(Some(&r3)), Mastery::Learning);
        let r4 = rate(Some(&r3), Grade::Easy, "2026-12-14").unwrap();
        assert!(r4.interval >= 26.0 && r4.ease > START_EASE);
        assert_eq!(mastery(Some(&r4)), Mastery::Solid);
        let forgot = rate(Some(&r4), Grade::Again, "2027-01-20").unwrap();
        assert_eq!(
            (
                forgot.due.as_str(),
                forgot.interval,
                forgot.reps,
                forgot.lapses
            ),
            ("2027-01-20", 0.0, 0, 1)
        );
        assert_eq!(mastery(Some(&forgot)), Mastery::Shaky);
        let hard = rate(Some(&r2), Grade::Hard, "2026-12-06").unwrap();
        assert!(hard.interval > r2.interval && hard.interval < r3.interval && hard.ease < r2.ease);
        // Ease never leaves its bounds.
        let mut r = r1;
        for _ in 0..20 {
            r = rate(Some(&r), Grade::Again, today).unwrap();
        }
        assert_eq!(r.ease, 1.3);
        assert!(rate(None, Grade::Good, "kaputt").is_none());
        assert_eq!(mastery(None), Mastery::New);
    }
}
