use elioscope_core::{market_ledger::Record, market_log::sale_notices};

#[test]
fn reads_only_confirmed_system_notices_and_handles_midnight() {
    let log = concat!(
        "23:59:59,900 - [Información (juego)] Durante tu ausencia, has vendido 2 objetos por un precio total de 12.500§.\r\n",
        "00:00:00,010 - [Comercio] Durante tu ausencia, has vendido 9 objetos por un precio total de 900§.\n",
        "00:00:01,100 - [Información (juego)] Durante tu ausencia, has vendido 3 objetos por un precio total de 1000§.\n",
        "00:00:02,000 - [Información (juego)] Durante tu ausencia, has vendido 3 objetos por un precio total de 12.34§.\n",
        "00:00:03,000 - [Información (juego)] Has comprado 2 objetos por 1.234§."
    );
    let day = 172_800_000;
    let notices = sale_notices(log.as_bytes(), day).unwrap();
    assert_eq!(notices.len(), 2);
    assert!(
        matches!(notices[0], Record::SaleNotice { occurred_at, quantity: 2, kamas: 12500, .. } if occurred_at == day - 100)
    );
    assert!(
        matches!(notices[1], Record::SaleNotice { occurred_at, quantity: 3, kamas: 1000, .. } if occurred_at == day + 1100)
    );
}

#[test]
fn generates_stable_ids_and_preserves_two_identical_notices() {
    let row = "10:30:00,123 - [Información (juego)] Durante tu ausencia, has vendido 1 objeto por un precio total de 250§.";
    let log = format!("{row}\n{row}\n");
    let once = sale_notices(row.as_bytes(), 172_800_000).unwrap();
    let twice = sale_notices(log.as_bytes(), 172_800_000).unwrap();
    assert!(twice.contains(&once[0]));
    assert_ne!(twice[0], twice[1]);
    assert_eq!(twice, sale_notices(log.as_bytes(), 172_800_000).unwrap());
    assert!(sale_notices(&[0xff], 172_800_000).is_err());
}
