//! Shared native and WebAssembly core for Elioscope.

pub mod build_solver;
pub mod constraint_reality;
pub mod craft_plan;
pub mod formulas;
pub mod inventory_first;
pub mod log_parser;
pub mod market_ledger;
pub mod market_log;
pub mod set_forge;

/// Returns the version of the core linked by the current client.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen(js_name = coreVersion))]
pub fn core_version() -> String {
    env!("CARGO_PKG_VERSION").to_owned()
}

#[cfg(test)]
mod tests {
    #[test]
    fn reports_the_linked_crate_version() {
        assert_eq!(super::core_version(), env!("CARGO_PKG_VERSION"));
    }
}
