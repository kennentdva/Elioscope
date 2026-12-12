//! The fight's challenge (reto). The log only says at the end whether it was passed
//! («Se ha superado el reto X»), so the challenge is read from the screen when a fight starts,
//! like a screenshot (nothing is sent to Wakfu), and named with the game's own texts:
//! `content.140` name, `content.141` goal, `content.142` rules, read from the player's install.

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
pub struct ChallengeText {
    pub name: String,
    pub goal: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rules: Option<String>,
}

/// Challenges from a `texts_<lang>.properties` file, by id; rows without a name or goal are dropped.
pub fn challenge_rows(text: &str) -> Vec<ChallengeText> {
    use std::collections::BTreeMap;
    let mut rows: BTreeMap<u64, [Option<String>; 3]> = BTreeMap::new();
    for line in text.lines() {
        let Some(rest) = line.strip_prefix("content.") else { continue };
        let Some((kind, rest)) = rest.split_once('.') else { continue };
        let column = match kind {
            "140" => 0,
            "141" => 1,
            "142" => 2,
            _ => continue,
        };
        let Some((id, value)) = rest.split_once('=') else { continue };
        let Ok(id) = id.parse::<u64>() else { continue };
        // Rules come as several lines joined by «\n» in the file.
        let value = value
            .split("\\n")
            .map(|part| part.trim().trim_end_matches('.').trim())
            .filter(|part| !part.is_empty())
            .collect::<Vec<_>>()
            .join(" · ");
        if !value.is_empty() && !value.contains("{[") && !value.contains("[#") {
            rows.entry(id).or_default()[column] = Some(value);
        }
    }
    rows.into_values()
        .filter_map(|[name, goal, rules]| Some(ChallengeText { name: name?, goal: goal?, rules }))
        .collect()
}

/// Lowercase, without accents or punctuation, single spaces: how OCR text is compared.
fn fold(text: &str) -> String {
    let mapped: String = text
        .chars()
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ä' | 'Á' | 'À' | 'Â' | 'Ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' | 'É' | 'È' | 'Ê' | 'Ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' | 'Í' | 'Ì' | 'Î' | 'Ï' => 'i',
            'ó' | 'ò' | 'ô' | 'ö' | 'Ó' | 'Ò' | 'Ô' | 'Ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' | 'Ú' | 'Ù' | 'Û' | 'Ü' => 'u',
            'ñ' | 'Ñ' => 'n',
            'ç' | 'Ç' => 'c',
            c if c.is_alphanumeric() => c.to_ascii_lowercase(),
            _ => ' ',
        })
        .collect();
    mapped.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Chat lines (the last fight's «No se ha superado el reto X», trade messages) must never name
/// this fight's challenge.
fn is_chat(line: &str) -> bool {
    let trimmed = line.trim_start();
    trimmed.starts_with('[') || line.contains("superado") || line.contains("réussi") || line.contains("échoué")
}

/// The challenge shown in a screen read, if any. The goal text is the strong proof (it shows
/// with the name at the start of the fight and in the icon's tooltip): an OCR line that is a
/// good piece of one goal, or a goal found whole in the joined text. A line that is exactly a
/// challenge's name counts only if «reto» is also on screen outside the chat.
pub fn find_challenge<'a>(lines: &[String], known: &'a [ChallengeText]) -> Option<&'a ChallengeText> {
    let screen: Vec<String> = lines.iter().filter(|line| !is_chat(line)).map(|line| fold(line)).filter(|line| !line.is_empty()).collect();
    if screen.is_empty() {
        return None;
    }
    let joined = screen.join(" ");
    let mut best: Option<(usize, &ChallengeText)> = None;
    for challenge in known {
        let goal = fold(&challenge.goal);
        if goal.len() < 10 {
            continue;
        }
        let mut score = if joined.contains(&goal) { goal.len() } else { 0 };
        for line in &screen {
            if line.len() >= 15 && goal.contains(line.as_str()) {
                score = score.max(line.len());
            }
        }
        if score > 0 && best.is_none_or(|(kept, _)| score > kept) {
            best = Some((score, challenge));
        }
    }
    if let Some((_, challenge)) = best {
        return Some(challenge);
    }
    let says_challenge = screen.iter().any(|line| line.split(' ').any(|word| word == "reto" || word == "retos"));
    if !says_challenge {
        return None;
    }
    known.iter().find(|challenge| {
        let name = fold(&challenge.name);
        screen.iter().any(|line| *line == name || line.strip_prefix("reto ") == Some(name.as_str()))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    // Fictitious file in the game's format.
    const TEXTS: &str = "content.140.18=Nómada\ncontent.141.18=Terminar el turno habiendo gastado todos los PM.\ncontent.142.18=El objetivo que termina su turno debe ser un jugador.\\nCuenta cada turno\n\
content.140.40=Por Duplicado\ncontent.141.40=Hay que matar a los monstruos de dos en dos durante el turno de un único jugador.\n\
content.140.51=Supervivencia\ncontent.141.51=No quedar K.O.\n\
content.140.60=Sin objetivo\n\
content.3.18=Seísmo\ncontent.141.70={[1*]?Uno:Otro}\n";

    fn lines(text: &[&str]) -> Vec<String> {
        text.iter().map(|line| line.to_string()).collect()
    }

    #[test]
    fn reads_the_challenges_of_the_game_texts() {
        let rows = challenge_rows(TEXTS);
        assert_eq!(rows.len(), 3, "a name without goal, or a goal with placeholders, is not a challenge");
        assert_eq!(rows[0].name, "Nómada");
        assert_eq!(rows[0].goal, "Terminar el turno habiendo gastado todos los PM");
        assert_eq!(rows[0].rules.as_deref(), Some("El objetivo que termina su turno debe ser un jugador · Cuenta cada turno"));
        assert_eq!(rows[2].rules, None);
    }

    #[test]
    fn finds_the_challenge_by_its_goal_even_cut_in_two_lines_and_without_accents() {
        let known = challenge_rows(TEXTS);
        let screen = lines(&["Turno 1", "Nomada", "Terminar el turno habiendo", "gastado todos los PM.", "15186"]);
        assert_eq!(find_challenge(&screen, &known).map(|c| c.name.as_str()), Some("Nómada"));
        let one_line = lines(&["Hay que matar a los monstruos de dos en dos"]);
        assert_eq!(find_challenge(&one_line, &known).map(|c| c.name.as_str()), Some("Por Duplicado"));
    }

    #[test]
    fn the_last_fights_result_in_the_chat_never_names_this_fights_challenge() {
        let known = challenge_rows(TEXTS);
        let chat = lines(&["[Información (juego)] No se ha superado el reto Nómada.", "No se ha superado el reto Por Duplicado.", "Turno 1"]);
        assert_eq!(find_challenge(&chat, &known), None);
        let name_only = lines(&["Supervivencia", "Lordz Yuca"]);
        assert_eq!(find_challenge(&name_only, &known), None, "a bare name could be anything");
        let with_title = lines(&["Retos", "Supervivencia"]);
        assert_eq!(find_challenge(&with_title, &known).map(|c| c.name.as_str()), Some("Supervivencia"));
        assert_eq!(find_challenge(&lines(&["Turno 3", "Pasar tu turno"]), &known), None);
    }
}
