//! Allocate owned copies across all eligible slots before planning purchases.

use crate::build_solver::{SolveRequest, SolveResult, solve_with_stock};
use serde::Deserialize;
use std::collections::BTreeMap;

#[derive(Debug, Deserialize)]
pub struct InventoryEntry {
    pub item_id: u32,
    /// Number of interchangeable, unenchanted copies selected for this search.
    pub quantity: u32,
}

pub fn solve_inventory(
    request: &SolveRequest,
    inventory: &[InventoryEntry],
) -> Result<SolveResult, &'static str> {
    let mut stock = BTreeMap::new();
    for entry in inventory {
        if entry.item_id == 0 {
            return Err("invalid inventory item id");
        }
        if entry.quantity > 0 {
            let quantity = stock.entry(entry.item_id).or_insert(0_u32);
            *quantity = quantity
                .checked_add(entry.quantity)
                .ok_or("inventory quantity overflow")?;
        }
    }
    solve_with_stock(request, Some(&stock))
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen(js_name = solveInventoryBuild)]
pub fn solve_inventory_build(json: &str) -> Result<String, wasm_bindgen::JsValue> {
    use wasm_bindgen::JsValue;
    #[derive(Deserialize)]
    struct Input {
        request: SolveRequest,
        inventory: Vec<InventoryEntry>,
    }
    let input: Input =
        serde_json::from_str(json).map_err(|error| JsValue::from_str(&error.to_string()))?;
    let result = solve_inventory(&input.request, &input.inventory).map_err(JsValue::from_str)?;
    serde_json::to_string(&result).map_err(|error| JsValue::from_str(&error.to_string()))
}
