//! Offline import of the observed Spanish sale notice in Wakfu's local log.

use crate::{log_parser::log_record, market_ledger::Record};
use std::collections::HashMap;

const DAY_MS: u64 = 86_400_000;

/// The anchor is the UTC instant of local midnight on the date of the last log line.
/// A notice's timestamp is when the notice was logged, not the time of the individual sales.
pub fn sale_notices(log: &[u8], end_day_midnight_utc: u64) -> Result<Vec<Record>, &'static str> {
    let text = std::str::from_utf8(log).map_err(|_| "invalid UTF-8 log")?;
    let mut midnight = end_day_midnight_utc;
    let mut later = None;
    let mut notices = Vec::new();
    let mut occurrences = HashMap::<(u64, u32, u64), usize>::new();
    for line in text.rsplit('\n') {
        let Some((clock, channel, body)) = log_record(line) else {
            continue;
        };
        if later.is_some_and(|next| clock > next + DAY_MS / 2) {
            midnight = midnight
                .checked_sub(DAY_MS)
                .ok_or("log date precedes the epoch")?;
        }
        later = Some(clock);
        if channel != "Información (juego)" {
            continue;
        }
        let Some((quantity, kamas)) = parse_notice(body) else {
            continue;
        };
        let occurred_at = midnight
            .checked_add(clock)
            .ok_or("log timestamp overflow")?;
        let occurrence = occurrences
            .entry((occurred_at, quantity, kamas))
            .or_default();
        *occurrence += 1;
        let id = format!("wakfu-sale-notice:{occurred_at}:{quantity}:{kamas}:{occurrence}");
        notices.push(Record::SaleNotice {
            id,
            occurred_at,
            quantity,
            kamas,
        });
    }
    notices.reverse();
    Ok(notices)
}

fn parse_notice(body: &str) -> Option<(u32, u64)> {
    let body = body
        .trim_end()
        .strip_prefix("Durante tu ausencia, has vendido ")?;
    let (quantity, rest) = body.split_once(' ')?;
    let quantity = u32::try_from(parse_amount(quantity)?).ok()?;
    let price = rest
        .strip_prefix("objetos por un precio total de ")
        .or_else(|| rest.strip_prefix("objeto por un precio total de "))?
        .strip_suffix("§.")?
        .trim_end();
    Some((quantity, parse_amount(price)?))
}

fn parse_amount(text: &str) -> Option<u64> {
    let mut segments = text.split('.');
    let first = segments.next()?;
    let mut amount = parse_digits(first)?;
    if text.contains('.') && first.len() > 3 {
        return None;
    }
    for part in segments {
        if part.len() != 3 {
            return None;
        }
        amount = amount.checked_mul(1000)?.checked_add(parse_digits(part)?)?;
    }
    (amount > 0).then_some(amount)
}

fn parse_digits(text: &str) -> Option<u64> {
    if text.is_empty() || !text.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    text.parse().ok()
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen(js_name = parseMarketSaleNotices)]
pub fn parse_market_sale_notices(
    log: &[u8],
    end_day_midnight_utc: u64,
) -> Result<String, wasm_bindgen::JsValue> {
    use wasm_bindgen::JsValue;
    let records = sale_notices(log, end_day_midnight_utc).map_err(JsValue::from_str)?;
    serde_json::to_string(&records).map_err(|error| JsValue::from_str(&error.to_string()))
}
