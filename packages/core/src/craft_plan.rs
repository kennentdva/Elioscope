//! Local crafting plan adapted from the shared stock traversal in Wakfu Professions Overlay.
//! Copyright (c) 2026 TheProdigy27. See THIRD_PARTY_NOTICES.md for the MIT terms.

use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

const MAX_QUANTITY: u64 = (1 << 53) - 1;

#[derive(Debug, Deserialize)]
pub struct ItemQuantity {
    pub item_id: u32,
    pub quantity: u64,
}

#[derive(Debug, Deserialize)]
pub struct Recipe {
    pub id: u32,
    pub product: ItemQuantity,
    pub job_id: u32,
    pub level: u32,
    #[serde(default)]
    pub upgrade: bool,
    pub ingredients: Vec<ItemQuantity>,
}

#[derive(Debug, Deserialize)]
pub struct Request {
    pub recipes: Vec<Recipe>,
    pub targets: Vec<ItemQuantity>,
    #[serde(default)]
    pub inventory: BTreeMap<u32, u64>,
    #[serde(default)]
    pub buy: BTreeSet<u32>,
    #[serde(default)]
    pub recipe_choices: BTreeMap<u32, u32>,
}

#[derive(Debug, Serialize)]
pub struct Step {
    pub recipe_id: u32,
    pub item_id: u32,
    pub job_id: u32,
    pub level: u32,
    pub batches: u64,
    pub produced: u64,
}

#[derive(Debug, Default, Serialize)]
pub struct Plan {
    pub steps: Vec<Step>,
    pub missing: BTreeMap<u32, u64>,
    pub remaining: BTreeMap<u32, u64>,
}

fn bounded(value: Option<u64>) -> Result<u64, String> {
    value
        .filter(|value| *value <= MAX_QUANTITY)
        .ok_or_else(|| "La cantidad excede el rango seguro.".into())
}

fn valid_quantity(item: &ItemQuantity) -> bool {
    item.item_id != 0 && (1..=MAX_QUANTITY).contains(&item.quantity)
}

pub fn plan(request: Request) -> Result<Plan, String> {
    if request.targets.is_empty() || request.targets.iter().any(|item| !valid_quantity(item)) {
        return Err("Indica al menos un objeto y una cantidad válida.".into());
    }
    if request
        .inventory
        .iter()
        .any(|(&id, &quantity)| id == 0 || quantity > MAX_QUANTITY)
    {
        return Err("Inventario inválido.".into());
    }

    let mut alternatives = BTreeMap::<u32, Vec<&Recipe>>::new();
    let mut recipe_ids = BTreeSet::new();
    for recipe in &request.recipes {
        if recipe.id == 0
            || !recipe_ids.insert(recipe.id)
            || !valid_quantity(&recipe.product)
            || recipe.ingredients.iter().any(|item| !valid_quantity(item))
        {
            return Err(format!("Receta inválida: {}.", recipe.id));
        }
        alternatives
            .entry(recipe.product.item_id)
            .or_default()
            .push(recipe);
    }
    let mut selected = BTreeMap::new();
    for (item, options) in alternatives {
        if let Some(id) = request.recipe_choices.get(&item) {
            let recipe = options
                .into_iter()
                .find(|option| option.id == *id)
                .ok_or_else(|| format!("La receta {id} no produce el objeto {item}."))?;
            selected.insert(item, recipe);
        } else if let Some(recipe) = options
            .into_iter()
            .filter(|recipe| !recipe.upgrade)
            .min_by_key(|recipe| (recipe.level, recipe.id))
        {
            selected.insert(item, recipe);
        }
    }
    if request
        .recipe_choices
        .keys()
        .any(|item| !selected.contains_key(item))
    {
        return Err("Una variante seleccionada no existe en el catálogo.".into());
    }

    let mut planner = Planner {
        selected,
        buy: request.buy,
        active: BTreeSet::new(),
        visits: 0,
        output: Plan {
            remaining: request.inventory,
            ..Plan::default()
        },
    };
    for target in request.targets {
        planner.need(target.item_id, target.quantity)?;
    }
    planner.output.remaining.retain(|_, quantity| *quantity > 0);
    Ok(planner.output)
}

struct Planner<'a> {
    selected: BTreeMap<u32, &'a Recipe>,
    buy: BTreeSet<u32>,
    active: BTreeSet<u32>,
    visits: usize,
    output: Plan,
}

impl Planner<'_> {
    fn need(&mut self, item: u32, quantity: u64) -> Result<(), String> {
        self.visits += 1;
        if self.visits > 100_000 || self.active.len() >= 64 {
            return Err("El árbol de fabricación supera el límite de cálculo.".into());
        }
        let stock = self.output.remaining.entry(item).or_default();
        let reserved = (*stock).min(quantity);
        *stock -= reserved;
        let missing = quantity - reserved;
        if missing == 0 {
            return Ok(());
        }
        let Some(recipe) = self
            .selected
            .get(&item)
            .copied()
            .filter(|_| !self.buy.contains(&item))
        else {
            let total = self.output.missing.entry(item).or_default();
            *total = bounded(total.checked_add(missing))?;
            return Ok(());
        };
        if !self.active.insert(item) {
            return Err(format!(
                "Ciclo de recetas en el objeto {item}. Selecciona otra receta o márcalo para obtener fuera del plan."
            ));
        }
        let batches = missing.div_ceil(recipe.product.quantity);
        let produced = bounded(batches.checked_mul(recipe.product.quantity))?;
        for ingredient in &recipe.ingredients {
            self.need(
                ingredient.item_id,
                bounded(batches.checked_mul(ingredient.quantity))?,
            )?;
        }
        self.active.remove(&item);
        // Postorder keeps the actual ingredient batches ahead of the recipe that uses them.
        let stock = self.output.remaining.entry(item).or_default();
        *stock = bounded(stock.checked_add(produced - missing))?;
        self.output.steps.push(Step {
            recipe_id: recipe.id,
            item_id: item,
            job_id: recipe.job_id,
            level: recipe.level,
            batches,
            produced,
        });
        Ok(())
    }
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen(js_name = planCraft)]
pub fn plan_craft(json: &str) -> Result<String, wasm_bindgen::JsValue> {
    use wasm_bindgen::JsValue;
    let request =
        serde_json::from_str(json).map_err(|error| JsValue::from_str(&error.to_string()))?;
    let result = plan(request).map_err(|error| JsValue::from_str(&error))?;
    serde_json::to_string(&result).map_err(|error| JsValue::from_str(&error.to_string()))
}
