use elioscope_core::market_ledger::*;

fn sale(id: &str, item_id: u32, quantity: u32, kamas: u64, notice: Option<&str>) -> Record {
    Record::Sale {
        id: id.into(),
        occurred_at: 10,
        item_id,
        quantity,
        kamas,
        fee: Some(2),
        notice_id: notice.map(str::to_owned),
    }
}

#[test]
fn reconciles_summary_and_detailed_sales_without_inventing_missing_items() {
    let notice = Record::SaleNotice {
        id: "notice".into(),
        occurred_at: 10,
        quantity: 5,
        kamas: 500,
    };
    let detail = sale("sale-a", 42, 3, 300, Some("notice"));
    let other = sale("sale-b", 7, 1, 450, None);
    let records = [notice, detail.clone(), detail, other];
    let units = summarize(&records, None, Ranking::Units).unwrap();
    assert_eq!(units.sales_kamas, 950);
    assert_eq!(units.sale_units, 6);
    assert_eq!(units.unattributed_sales_kamas, 200);
    assert_eq!(units.ranking[0].item_id, 42);
    assert_eq!(units.net_sales_kamas, None);
    let revenue = summarize(&records, None, Ranking::Revenue).unwrap();
    assert_eq!(revenue.ranking[0].item_id, 7);
}

#[test]
fn a_set_uses_confirmed_purchase_cost_and_cannot_reuse_a_copy() {
    let purchase = Record::Purchase {
        id: "purchase".into(),
        occurred_at: 10,
        item_id: 42,
        quantity: 3,
        kamas: 100,
    };
    let allocate = |id: &str, build: &str, quantity| Record::SetPurchase {
        id: id.into(),
        purchase_id: "purchase".into(),
        set_id: build.into(),
        slot: "ring".into(),
        quantity,
    };
    let records = [
        purchase.clone(),
        allocate("a", "one", 1),
        allocate("b", "two", 2),
    ];
    let report = summarize(&records, Some(Period { from: 20, to: 30 }), Ranking::Units).unwrap();
    assert_eq!(report.purchase_kamas, 0);
    assert_eq!(report.sets[0].paid_kamas, 34);
    assert_eq!(report.sets[1].paid_kamas, 66);
    assert!(
        summarize(
            &[purchase, allocate("a", "one", 2), allocate("b", "two", 2)],
            None,
            Ranking::Units
        )
        .is_err()
    );
}

#[test]
fn conflicting_duplicates_and_overstated_notice_matches_are_rejected() {
    let a = sale("same", 42, 1, 30, None);
    let b = sale("same", 42, 1, 40, None);
    assert!(summarize(&[a, b], None, Ranking::Units).is_err());
    let notice = Record::SaleNotice {
        id: "notice".into(),
        occurred_at: 10,
        quantity: 1,
        kamas: 30,
    };
    assert!(
        summarize(
            &[notice, sale("different", 42, 2, 40, Some("notice"))],
            None,
            Ranking::Units
        )
        .is_err()
    );
}

#[test]
fn reconciles_a_previously_imported_sale_without_rewriting_it() {
    let detail = sale("sale", 42, 2, 100, None);
    let records = [
        detail,
        Record::SaleNotice {
            id: "notice".into(),
            occurred_at: 20,
            quantity: 2,
            kamas: 100,
        },
        Record::ReconcileSale {
            id: "link".into(),
            sale_id: "sale".into(),
            notice_id: "notice".into(),
        },
    ];
    let report = summarize(&records, None, Ranking::Revenue).unwrap();
    assert_eq!(report.sales_kamas, 100);
    assert_eq!(report.net_sales_kamas, Some(98));
    let later = summarize(
        &records,
        Some(Period { from: 20, to: 30 }),
        Ranking::Revenue,
    )
    .unwrap();
    assert_eq!(later.sales_kamas, 0);
}
