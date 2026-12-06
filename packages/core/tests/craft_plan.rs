use elioscope_core::craft_plan::{ItemQuantity, Recipe, Request, plan};
use std::collections::BTreeMap;

fn item(item_id: u32, quantity: u64) -> ItemQuantity {
    ItemQuantity { item_id, quantity }
}

fn recipe(id: u32, product: ItemQuantity, ingredients: Vec<ItemQuantity>) -> Recipe {
    Recipe {
        id,
        product,
        job_id: 1,
        level: 10,
        upgrade: false,
        ingredients,
    }
}

fn request(recipes: Vec<Recipe>, targets: Vec<ItemQuantity>) -> Request {
    Request {
        recipes,
        targets,
        inventory: Default::default(),
        buy: Default::default(),
        recipe_choices: Default::default(),
    }
}

#[test]
fn orders_batches_and_uses_inventory_and_surplus_across_targets() {
    let mut input = request(
        vec![
            recipe(1, item(2, 1), vec![item(4, 2)]),
            recipe(2, item(4, 3), vec![item(5, 2)]),
            recipe(3, item(3, 1), vec![item(4, 1)]),
        ],
        vec![item(2, 1), item(3, 1)],
    );
    input.inventory = BTreeMap::from([(4, 1), (5, 1)]);
    let output = plan(input).unwrap();
    assert_eq!(
        output
            .steps
            .iter()
            .map(|step| step.recipe_id)
            .collect::<Vec<_>>(),
        vec![2, 1, 3]
    );
    assert_eq!(output.missing, BTreeMap::from([(5, 1)]));
    assert_eq!(output.remaining, BTreeMap::from([(4, 1)]));
}

#[test]
fn cycles_require_an_explicit_alternative_and_choices_must_match_products() {
    let recipes = || {
        vec![
            recipe(1, item(2, 2), vec![item(3, 1)]),
            recipe(2, item(3, 1), vec![item(2, 1)]),
        ]
    };
    let cycle = plan(request(recipes(), vec![item(2, 1)])).unwrap_err();
    assert!(cycle.contains("Ciclo"));
    let mut explicit = request(recipes(), vec![item(2, 1)]);
    explicit.buy.insert(3);
    let output = plan(explicit).unwrap();
    assert_eq!(output.missing, BTreeMap::from([(3, 1)]));
    assert_eq!(output.steps[0].produced, 2);
    let mut invalid = request(recipes(), vec![item(2, 1)]);
    invalid.recipe_choices.insert(2, 2);
    assert!(plan(invalid).unwrap_err().contains("no produce"));
}
