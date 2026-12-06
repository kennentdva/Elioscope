use elioscope_core::log_parser::{
    Element, EventKind, Language, LocalCommand, LogParser, is_combat_log_line,
    is_combat_or_reward_log_line, parse_local_command,
};

#[test]
fn reads_taktik_cast_formats_without_attributing_later_damage() {
    let mut parser = LogParser::default();
    for (channel, line, language, critical) in [
        (
            "Información (combate)",
            "Ada lanza el hechizo Flujo. (Crítico)",
            Language::Es,
            true,
        ),
        ("Fight Log", "Ada casts Flux.", Language::En, false),
        (
            "Information (combat)",
            "Ada lance le sort Flux (Critiques)",
            Language::Fr,
            true,
        ),
    ] {
        let cast = parse(&mut parser, channel, line);
        assert_eq!(cast.language, language);
        assert!(
            matches!(cast.event, EventKind::SpellCast { caster, critical: observed, .. } if caster == "Ada" && observed == critical)
        );
    }
    assert!(
        parser
            .parse_line("12:05:07,038 - [Comercio] Ada lanza el hechizo Flujo.")
            .is_none()
    );
    let hit = parse(
        &mut parser,
        "Información (combate)",
        "Jalató: -30 PdV (fuego)",
    );
    assert!(matches!(hit.event, EventKind::Damage { source: None, .. }));
}

fn parse(
    parser: &mut LogParser,
    channel: &str,
    body: &str,
) -> elioscope_core::log_parser::LogEvent {
    parser
        .parse_line(&format!("12:05:07,038 - [{channel}] {body}"))
        .unwrap()
}

#[test]
fn recognizes_localized_damage_and_turns() {
    let mut parser = LogParser::default();
    for (channel, turn, hit, language, element) in [
        (
            "Información (combate)",
            "Turno",
            "Jalató: -1.234 PdV (fuego)",
            Language::Es,
            Element::Fire,
        ),
        (
            "Information (combat)",
            "Turn",
            "Gobball: -1,234 HP (water)",
            Language::En,
            Element::Water,
        ),
        (
            "Information (combat)",
            "Tour",
            "Bouftou : -1\u{202f}234 PV (terre)",
            Language::Fr,
            Element::Earth,
        ),
        (
            "Informação (combate)",
            "Turno",
            "Papatudo: -1.234 PV (ar)",
            Language::Pt,
            Element::Air,
        ),
    ] {
        let round = parse(&mut parser, channel, &format!("--- {turn} 3 ---"));
        assert!(matches!(round.event, EventKind::RoundStarted { round: 3 }));
        let damage = parse(&mut parser, channel, hit);
        assert_eq!(damage.language, language);
        assert!(
            matches!(damage.event, EventKind::Damage { amount: 1234, element: Some(actual), .. } if actual == element)
        );
    }
}

#[test]
fn attributes_only_matching_effects_to_the_tracked_source() {
    let mut parser = LogParser::default();
    let channel = "Información (combate)";
    let application = parse(
        &mut parser,
        channel,
        "Ada: Jalató se encuentra bajo el estado 'Veneno lunar'",
    );
    assert!(
        matches!(application.event, EventKind::StateApplied { source: Some(source), .. } if source == "Ada")
    );
    let hit = parse(&mut parser, channel, "Jalató: -45 PdV (luz) (Veneno lunar)");
    assert!(
        matches!(hit.event, EventKind::Damage { source: Some(source), effect: Some(effect), .. } if source == "Ada" && effect == "Veneno lunar")
    );
    let other = parse(&mut parser, channel, "Otro: -45 PdV (luz) (Veneno lunar)");
    assert!(matches!(
        other.event,
        EventKind::Damage { source: None, .. }
    ));
    let ended = parse(
        &mut parser,
        channel,
        "Combate terminado, consulta el resumen de fin de combate.",
    );
    assert!(matches!(ended.event, EventKind::CombatEnded));
    let hit = parse(&mut parser, channel, "Jalató: -45 PdV (luz) (Veneno lunar)");
    assert!(matches!(hit.event, EventKind::Damage { source: None, .. }));
}

#[test]
fn attributes_glyphs_and_traps_only_when_ownership_is_unambiguous() {
    let mut parser = LogParser::default();
    let channel = "Información (combate)";
    parse(&mut parser, channel, "Ada: Pone el glifo Llama");
    let glyph = parse(&mut parser, channel, "Jalató: -9 PdV (fuego) (Llama)");
    assert!(
        matches!(glyph.event, EventKind::Damage { source: Some(source), .. } if source == "Ada")
    );
    parse(&mut parser, channel, "Ada: Pone la trampa Trampa Lunar");
    parse(&mut parser, channel, "Lia: Pone la trampa Trampa Lunar");
    let trap = parse(&mut parser, channel, "Jalató: -9 PdV (luz) (Trampa Lunar)");
    assert!(
        matches!(trap.event, EventKind::Damage { source: None, effect: Some(effect), .. } if effect == "Trampa Lunar")
    );
}

#[test]
fn recognizes_state_removal_and_drops_attribution() {
    let mut parser = LogParser::default();
    let channel = "Information (combat)";
    parse(
        &mut parser,
        channel,
        "Ada: Gobball enters the state 'Poison'",
    );
    let removal = parse(&mut parser, channel, "Gobball leaves the state 'Poison'");
    assert!(matches!(removal.event, EventKind::StateRemoved { .. }));
    let hit = parse(&mut parser, channel, "Gobball: -7 HP (air) (Poison)");
    assert!(matches!(hit.event, EventKind::Damage { source: None, .. }));
}

#[test]
fn rejects_chat_spoofing_and_invalid_text() {
    let mut parser = LogParser::default();
    for line in [
        "[Información (combate)] Jalató: -42 PdV (fuego)",
        "12:05:07,038 - [Comercio] Ada: [Información (combate)] Jalató: -42 PdV (fuego)",
        "12:05:07,038 - [Privado] Ada: !reset",
        "12:05:07,038 - [Información (combate)] <img src=x>: -42 PdV (fuego)",
        "12:05:07,038 - [Información (combate)] Jalató: -12.34 PdV (fuego)",
        "12:05:07,038 - [Información (combate)] Jalató: -42 PdV (fuego)\n!reset",
    ] {
        assert!(parser.parse_line(line).is_none());
    }
    assert!(parser.parse_bytes(&[0xff]).is_err());
    assert!(parser.parse_line(&"x".repeat(5000)).is_none());
    assert_eq!(
        parse_local_command("!jefe Jalató Real"),
        Some(LocalCommand::Boss("Jalató Real".into()))
    );
    assert_eq!(parse_local_command("!craft <script>"), None);
}

#[test]
fn parses_spanish_support_xp_and_turn_signals_and_validates_combat_channel() {
    let mut parser = LogParser::default();
    let channel = "Información (combate)";

    assert!(is_combat_log_line(
        "12:05:07,038 - [Información (combate)] Ada: +288 PdV (Crítico)"
    ));
    assert!(!is_combat_log_line(
        "12:05:07,038 - [Comercio] Ada: +288 PdV (Crítico)"
    ));

    let heal = parse(&mut parser, channel, "Ada: +288 PdV (Crítico)");
    assert!(matches!(
        heal.event,
        EventKind::HealingReceived { ref target, amount: 288, lifesteal: false } if target == "Ada"
    ));
    assert!(
        parser
            .parse_line("12:05:07,038 - [Información (combate)] Ada: +0 PdV (Crítico)")
            .is_none()
    );

    let armor = parse(&mut parser, channel, "Ada: 2.000 Armadura (Tierra)");
    assert!(matches!(
        armor.event,
        EventKind::ArmorRecorded { ref target, amount: 2000 } if target == "Ada"
    ));
    assert!(
        parser
            .parse_line("12:05:07,038 - [Información (combate)] Ada: -500 Armadura (Tierra)")
            .is_none()
    );

    let xp = parse(
        &mut parser,
        channel,
        "Ada: +42.950.634 puntos de XP.  Próximo nivel en: 991.840.608.",
    );
    assert!(matches!(
        xp.event,
        EventKind::ExperienceGained { ref target, amount: 42_950_634 } if target == "Ada"
    ));

    let carried_one = parse(
        &mut parser,
        channel,
        "1 segundo devuelto para el siguiente turno.",
    );
    assert!(matches!(
        carried_one.event,
        EventKind::TurnTimeCarried { seconds: 1 }
    ));

    let carried_many = parse(
        &mut parser,
        channel,
        "48 segundos devueltos para el siguiente turno.",
    );
    assert!(matches!(
        carried_many.event,
        EventKind::TurnTimeCarried { seconds: 48 }
    ));

    let skipped = parse(&mut parser, channel, "Ada: Pasa su turno.");
    assert!(matches!(
        skipped.event,
        EventKind::TurnSkipped { ref target } if target == "Ada"
    ));
}

#[test]
fn parses_blocks_lifesteal_summons_and_post_fight_rewards_across_languages() {
    let mut parser = LogParser::default();

    let blocked_hit = parse(
        &mut parser,
        "Información (combate)",
        "Jalató: -1.477 PdV (Luz) (¡Anticipación!)",
    );
    assert!(matches!(
        blocked_hit.event,
        EventKind::Damage {
            amount: 1477,
            element: Some(Element::Light),
            blocked: true,
            ..
        }
    ));

    let lifesteal = parse(
        &mut parser,
        "Información (combate)",
        "Ada: +320 PdV (Neutral - Robo de vida)",
    );
    assert!(matches!(
        lifesteal.event,
        EventKind::HealingReceived {
            amount: 320,
            lifesteal: true,
            ..
        }
    ));

    let summon = parse(
        &mut parser,
        "Información (combate)",
        "Ada: Invoca un(a) Conejo",
    );
    assert!(matches!(
        summon.event,
        EventKind::Summon { ref summoner, summon: Some(ref name) } if summoner == "Ada" && name == "Conejo"
    ));

    let loot_line = "12:15:01,500 - [Información (juego)] Has recogido 4x Lana de Jalató.";
    assert!(is_combat_or_reward_log_line(loot_line));
    let loot = parser.parse_line(loot_line).unwrap();
    assert!(matches!(
        loot.event,
        EventKind::LootPicked { ref item, quantity: 4 } if item == "Lana de Jalató"
    ));

    let kamas_line = "12:15:01,600 - [Información (juego)] Has ganado 1.250 kamas.";
    let kamas = parser.parse_line(kamas_line).unwrap();
    assert!(matches!(kamas.event, EventKind::KamasWon { amount: 1250 }));

    // English fight log support + reward
    let en_end = parser
        .parse_line("12:16:00,000 - [Fight Log] The fight is over.")
        .unwrap();
    assert!(matches!(en_end.event, EventKind::CombatEnded));
    let en_heal = parser
        .parse_line("12:16:01,000 - [Fight Log] Ada: +200 HP (Neutral - Health Steal)")
        .unwrap();
    assert!(matches!(
        en_heal.event,
        EventKind::HealingReceived {
            amount: 200,
            lifesteal: true,
            ..
        }
    ));
}
