//! Confirmed local transactions and allocation of actual spend to sets.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Record {
    Purchase {
        id: String,
        occurred_at: u64,
        item_id: u32,
        quantity: u32,
        kamas: u64,
    },
    Sale {
        id: String,
        occurred_at: u64,
        item_id: u32,
        quantity: u32,
        kamas: u64,
        fee: Option<u64>,
        notice_id: Option<String>,
    },
    SaleNotice {
        id: String,
        occurred_at: u64,
        quantity: u32,
        kamas: u64,
    },
    SetPurchase {
        id: String,
        purchase_id: String,
        set_id: String,
        slot: String,
        quantity: u32,
    },
    ReconcileSale {
        id: String,
        sale_id: String,
        notice_id: String,
    },
}

impl Record {
    fn id(&self) -> &str {
        match self {
            Self::Purchase { id, .. }
            | Self::Sale { id, .. }
            | Self::SaleNotice { id, .. }
            | Self::SetPurchase { id, .. }
            | Self::ReconcileSale { id, .. } => id,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
pub struct Period {
    /// Inclusive UTC timestamp in milliseconds.
    pub from: u64,
    /// Exclusive UTC timestamp in milliseconds.
    pub to: u64,
}

#[derive(Clone, Copy, Debug, Default, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Ranking {
    #[default]
    Units,
    Revenue,
}

#[derive(Debug, Default, Serialize)]
pub struct Summary {
    pub purchase_kamas: u64,
    pub sales_kamas: u64,
    pub sale_units: u64,
    pub unattributed_sales_kamas: u64,
    pub unattributed_sale_units: u64,
    pub known_sale_fees: u64,
    pub net_sales_kamas: Option<u64>,
    pub ranking: Vec<ItemSales>,
    /// Set investments always cover all recorded purchases, independent of the sales report period.
    pub sets: Vec<SetSpend>,
}

#[derive(Debug, Default, Serialize)]
pub struct ItemSales {
    pub item_id: u32,
    pub units: u64,
    pub revenue_kamas: u64,
}

#[derive(Debug, Default, Serialize)]
pub struct SetSpend {
    pub set_id: String,
    pub paid_kamas: u64,
    pub allocations: Vec<Allocation>,
}

#[derive(Debug, Serialize)]
pub struct Allocation {
    pub purchase_id: String,
    pub item_id: u32,
    pub slot: String,
    pub quantity: u32,
    pub paid_kamas: u64,
}

fn add(total: &mut u64, value: u64) -> Result<(), &'static str> {
    *total = total.checked_add(value).ok_or("ledger total overflow")?;
    Ok(())
}

fn valid_label(value: &str) -> bool {
    !value.trim().is_empty()
        && value.len() <= 160
        && !value
            .chars()
            .any(|c| c.is_control() || matches!(c, '<' | '>'))
}

fn validate(record: &Record) -> Result<(), &'static str> {
    if !valid_label(record.id()) {
        return Err("invalid record id");
    }
    match record {
        Record::Purchase {
            item_id,
            quantity,
            kamas,
            ..
        }
        | Record::Sale {
            item_id,
            quantity,
            kamas,
            ..
        } if *item_id == 0 || *quantity == 0 || *kamas == 0 => Err("invalid transaction amount"),
        Record::Sale {
            kamas,
            fee: Some(fee),
            ..
        } if fee > kamas => Err("fee exceeds proceeds"),
        Record::SaleNotice {
            quantity, kamas, ..
        } if *quantity == 0 || *kamas == 0 => Err("invalid sale notice"),
        Record::SetPurchase {
            set_id,
            slot,
            purchase_id,
            quantity,
            ..
        } if !valid_label(set_id)
            || !valid_label(slot)
            || !valid_label(purchase_id)
            || *quantity == 0 =>
        {
            Err("invalid set allocation")
        }
        _ => Ok(()),
    }
}

pub fn summarize(
    records: &[Record],
    period: Option<Period>,
    ranking: Ranking,
) -> Result<Summary, &'static str> {
    if period.is_some_and(|period| period.from >= period.to) {
        return Err("invalid period");
    }
    let in_period = |time| period.is_none_or(|period| time >= period.from && time < period.to);
    let mut entries = BTreeMap::new();
    for record in records {
        validate(record)?;
        if entries
            .insert(record.id(), record)
            .is_some_and(|previous| previous != record)
        {
            return Err("conflicting record id");
        }
    }
    let mut summary = Summary::default();
    let mut links = BTreeMap::new();
    for record in entries.values() {
        if let Record::ReconcileSale {
            sale_id, notice_id, ..
        } = record
        {
            if !matches!(entries.get(sale_id.as_str()), Some(Record::Sale { .. })) {
                return Err("reconciliation does not reference a sale");
            }
            if links
                .insert(sale_id.as_str(), notice_id.as_str())
                .is_some_and(|old| old != notice_id)
            {
                return Err("sale reconciled to two different notices");
            }
        }
    }
    let mut details = BTreeMap::<&str, (u64, u64)>::new();
    let mut quantities = BTreeMap::<&str, u32>::new();
    let mut items = BTreeMap::new();
    let mut sets = BTreeMap::new();
    let mut fees_complete = true;

    for record in entries.values() {
        match record {
            Record::Purchase {
                occurred_at, kamas, ..
            } if in_period(*occurred_at) => add(&mut summary.purchase_kamas, *kamas)?,
            Record::Sale {
                id,
                occurred_at,
                item_id,
                quantity,
                kamas,
                fee,
                notice_id,
                ..
            } => {
                let recorded = notice_id.as_deref();
                let reconciled = links.get(id.as_str()).copied();
                if recorded.zip(reconciled).is_some_and(|(a, b)| a != b) {
                    return Err("sale reconciled to two different notices");
                }
                if let Some(id) = recorded.or(reconciled) {
                    if !matches!(entries.get(id), Some(Record::SaleNotice { .. })) {
                        return Err("sale notice not found");
                    }
                    let (detail_units, detail_kamas) = details.entry(id).or_default();
                    add(detail_units, u64::from(*quantity))?;
                    add(detail_kamas, *kamas)?;
                }
                if in_period(*occurred_at) {
                    let item = items.entry(*item_id).or_insert_with(|| ItemSales {
                        item_id: *item_id,
                        ..ItemSales::default()
                    });
                    add(&mut item.units, u64::from(*quantity))?;
                    add(&mut item.revenue_kamas, *kamas)?;
                    add(&mut summary.sale_units, u64::from(*quantity))?;
                    add(&mut summary.sales_kamas, *kamas)?;
                    add(&mut summary.known_sale_fees, fee.unwrap_or(0))?;
                    fees_complete &= fee.is_some();
                }
            }
            Record::SetPurchase {
                purchase_id,
                set_id,
                slot,
                quantity,
                ..
            } => {
                let Some(Record::Purchase {
                    item_id,
                    quantity: bought,
                    kamas,
                    ..
                }) = entries.get(purchase_id.as_str())
                else {
                    return Err("allocation does not reference a purchase");
                };
                let used = quantities.entry(purchase_id).or_default();
                let remaining = bought - *used;
                if *quantity > remaining {
                    return Err("allocation exceeds purchased quantity");
                }
                // Split indivisible kamas exactly. The first units in stable allocation ID order receive the remainder.
                let extras = ((*kamas % u64::from(*bought)) as u32)
                    .saturating_sub(*used)
                    .min(*quantity);
                let share = *kamas / u64::from(*bought) * u64::from(*quantity) + u64::from(extras);
                *used += *quantity;
                let set = sets.entry(set_id).or_insert_with(|| SetSpend {
                    set_id: set_id.clone(),
                    ..SetSpend::default()
                });
                add(&mut set.paid_kamas, share)?;
                set.allocations.push(Allocation {
                    purchase_id: purchase_id.clone(),
                    item_id: *item_id,
                    slot: slot.clone(),
                    quantity: *quantity,
                    paid_kamas: share,
                });
            }
            _ => {}
        }
    }
    for (id, record) in entries {
        if let Record::SaleNotice {
            occurred_at,
            quantity,
            kamas,
            ..
        } = record
        {
            let (matched_units, matched_kamas) = details.get(id).copied().unwrap_or_default();
            let units = u64::from(*quantity)
                .checked_sub(matched_units)
                .ok_or("sales exceed notice quantity")?;
            let revenue = kamas
                .checked_sub(matched_kamas)
                .ok_or("sales exceed notice revenue")?;
            if (units == 0) != (revenue == 0) {
                return Err("sale notice reconciliation leaves inconsistent amounts");
            }
            if in_period(*occurred_at) && units > 0 {
                add(&mut summary.sale_units, units)?;
                add(&mut summary.sales_kamas, revenue)?;
                add(&mut summary.unattributed_sale_units, units)?;
                add(&mut summary.unattributed_sales_kamas, revenue)?;
                fees_complete = false;
            }
        }
    }
    summary.net_sales_kamas =
        fees_complete.then_some(summary.sales_kamas - summary.known_sale_fees);
    summary.sets = sets.into_values().collect();
    summary.ranking = items.into_values().collect();
    summary.ranking.sort_by_key(|item| {
        use std::cmp::Reverse;
        match ranking {
            Ranking::Units => (
                Reverse(item.units),
                Reverse(item.revenue_kamas),
                item.item_id,
            ),
            Ranking::Revenue => (
                Reverse(item.revenue_kamas),
                Reverse(item.units),
                item.item_id,
            ),
        }
    });
    Ok(summary)
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen(js_name = summarizeMarketLedger)]
pub fn summarize_market_ledger(json: &str) -> Result<String, wasm_bindgen::JsValue> {
    use wasm_bindgen::JsValue;
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct Input {
        records: Vec<Record>,
        period: Option<Period>,
        #[serde(default)]
        ranking: Ranking,
    }
    let input: Input =
        serde_json::from_str(json).map_err(|error| JsValue::from_str(&error.to_string()))?;
    let summary =
        summarize(&input.records, input.period, input.ranking).map_err(JsValue::from_str)?;
    serde_json::to_string(&summary).map_err(|error| JsValue::from_str(&error.to_string()))
}
