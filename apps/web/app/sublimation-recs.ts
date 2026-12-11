import type { SublimationItem } from './builder-data.ts';
import { classMechanic, type ClassRoleKey } from './class-mechanics.ts';

export type SublimationPick = {
  /** Base family name without roman tier (e.g. "Frenesí", "Ruina") or exact epic/relic name. */
  family: string;
  /** Short plain-Spanish reason why this sublimation fits the class/role. */
  reason: string;
};

export type ResolvedSublimationRec = {
  sub: SublimationItem;
  family: string;
  reason: string;
};

export type SublimationRecommendations = {
  roleLabel: string;
  standard: ResolvedSublimationRec[];
  epic: ResolvedSublimationRec[];
  relic: ResolvedSublimationRec[];
};

/** Class-specific signature sublimations (all 19 Wakfu 1.94 classes). */
const CLASS_SIGNATURE_SUBS: Record<number, { standard: SublimationPick[]; epic?: SublimationPick[]; relic?: SublimationPick[] }> = {
  // 1: Feca
  1: {
    standard: [
      { family: 'Armadura Pesada', reason: 'Aumenta armadura dada y aguante en primera línea' },
      { family: 'Caparazón', reason: 'Refuerza los escudos y glifos protectores' },
      { family: 'Bloqueo', reason: 'Sube el placaje y la capacidad de fijar jefes' },
      { family: 'Determinación', reason: 'Más resistencias cuando recibes golpes repetidos' },
    ],
    epic: [{ family: 'Pilar', reason: 'Ideal para tanquear y proteger aliados cercanos' }, { family: 'Inflexibilidad', reason: 'Resistencia y estabilidad ante controles' }],
    relic: [{ family: 'Robusto', reason: 'Aguante directo en primera línea' }, { family: 'Guardia Levantada', reason: 'Escudos y mitigación al cerrar turno' }],
  },
  // 2: Osamodas
  2: {
    standard: [
      { family: 'Frenesí', reason: 'Escala el daño por cantidad de hechizos lanzados' },
      { family: 'Influjo', reason: 'Más crítico para tus golpes y Forma Dragón' },
      { family: 'Altruismo', reason: 'Potencia curas y apoyo en Forma Dragón' },
    ],
    epic: [{ family: 'Brutalidad', reason: 'Daños finales consistentes en turno de burst' }, { family: 'Concentración Elemental', reason: 'Exprime tu elemento principal para invocaciones' }],
    relic: [{ family: 'Alternancia', reason: 'Premia combinar elementos en tus turnos' }, { family: 'Control del tiempo', reason: 'Más ritmo para invocar y potenciar' }],
  },
  // 3: Anutrof
  3: {
    standard: [
      { family: 'Frenesí', reason: 'Escala daño en ráfagas de Perforatroz o Filones' },
      { family: 'Emboscada', reason: 'Muy fuerte en Perforatroz cuerpo a cuerpo' },
      { family: 'Influjo', reason: 'Aumenta golpe crítico en turnos largos' },
      { family: 'Voluntad directa', reason: 'Ayuda a retirar PM con consistencia' },
    ],
    epic: [{ family: 'Brutalidad', reason: 'Aumenta daños en turnos clave' }, { family: 'Ciencia del Posicionamiento', reason: 'Aprovecha movimiento y colocación sobre Filones' }],
    relic: [{ family: 'Alternancia', reason: 'Rinde mucho al alternar elementos' }, { family: 'Exceso', reason: 'Más impacto en tu ráfaga principal' }],
  },
  // 4: Sram
  4: {
    standard: [
      { family: 'Media vuelta', reason: 'Sinergia directa con daño por la espalda' },
      { family: 'Emboscada', reason: 'Potencia golpes cuerpo a cuerpo y remates' },
      { family: 'Ruina', reason: 'Refuerza hemorragias y trampas (daño indirecto)' },
      { family: 'Frenesí', reason: 'Multiplica combos de varios hechizos por turno' },
    ],
    epic: [{ family: 'Anatomía', reason: 'Especial para daño por la espalda y remates' }, { family: 'Brutalidad', reason: 'Daños finales en melé' }],
    relic: [{ family: 'Alternancia', reason: 'Premia rotaciones multi-elemento' }, { family: 'Vehemencia', reason: 'Fuerte para ráfagas rápidas de asesino' }],
  },
  // 5: Xelor
  5: {
    standard: [
      { family: 'Frenesí', reason: 'El Xelor lanza muchos hechizos por turno' },
      { family: 'Ruina', reason: 'Aumenta daños indirectos de mecanismos y relojes' },
      { family: 'Longitud', reason: 'Potencia el ataque a distancia sobre esfera' },
      { family: 'Influjo del Wakfu', reason: 'Saca provecho de gastar y regenerar PW' },
    ],
    epic: [{ family: 'Brutalidad', reason: 'Multiplica tus turnos de burst' }, { family: 'Pacto Wakfu', reason: 'Aprovecha la gran rotación de PW del Xelor' }],
    relic: [{ family: 'Alternancia', reason: 'Ideal al alternar elementos cada turno' }, { family: 'Control del tiempo', reason: 'Sinergia natural con ritmo de turnos' }],
  },
  // 6: Zurcarák
  6: {
    standard: [
      { family: 'Influjo', reason: 'Sube aún más el crítico para activar pasivos' },
      { family: 'Balanza crítica', reason: 'Recompensa builds centradas en golpe crítico' },
      { family: 'Preparación Crítica', reason: 'Aumenta el impacto de tus críticos' },
      { family: 'Frenesí', reason: 'Escala daño en ráfagas de cartas y dados' },
    ],
    epic: [{ family: 'Secreto crítico', reason: 'Sinergia directa con builds de crítico alto' }, { family: 'Brutalidad', reason: 'Daños finales estables' }],
    relic: [{ family: 'Alternancia', reason: 'Premia rotaciones elementales' }, { family: 'Exceso', reason: 'Burst explosivo en turnos de suerte' }],
  },
  // 7: Aniripsa
  7: {
    standard: [
      { family: 'Altruismo', reason: 'Aumenta las curas directas al equipo' },
      { family: 'Cicatrización', reason: 'Curas más fuertes y sostenidas' },
      { family: 'Mano aliada', reason: 'Refuerza soporte y protección a aliados' },
      { family: 'Longitud', reason: 'Mantiene potencia a distancia segura' },
    ],
    epic: [{ family: 'Precisión quirúrgica', reason: 'Referencia para curadores puros' }, { family: 'Abnegación', reason: 'Prioriza curas y apoyo sobre daño propio' }],
    relic: [{ family: 'Salvación', reason: 'Curas y sostén de emergencia' }, { family: 'Confianza', reason: 'Estabilidad en curación turno a turno' }],
  },
  // 8: Yopuka
  8: {
    standard: [
      { family: 'Emboscada', reason: 'Daño cuerpo a cuerpo directo en melé' },
      { family: 'Frenesí', reason: 'Saca jugo a combos de varios hechizos en turno' },
      { family: 'Combate Cercano', reason: 'Potencia pelea pegado al objetivo' },
      { family: 'Influjo', reason: 'Asegura críticos en tus remates fuertes' },
    ],
    epic: [{ family: 'Brutalidad', reason: 'Daño bruto en turnos de carga' }, { family: 'Furia', reason: 'Sube potencia ofensiva en melé' }],
    relic: [{ family: 'Cara-a-cara', reason: 'Especial para peleadores cuerpo a cuerpo' }, { family: 'Alternancia', reason: 'Premia combos fuego/tierra/aire' }],
  },
  // 9: Ocra
  9: {
    standard: [
      { family: 'Longitud', reason: 'Más daño al atacar desde lejos' },
      { family: 'Emboscada alejada', reason: 'Potencia disparos a larga distancia' },
      { family: 'Frenesí', reason: 'Escala daño por flechas lanzadas en el turno' },
      { family: 'Visibilidad', reason: 'Aporta alcance para dominar el mapa' },
    ],
    epic: [{ family: 'Brutalidad', reason: 'Maximiza el burst a distancia' }, { family: 'Concentración Elemental', reason: 'Refuerza tu elemento principal' }],
    relic: [{ family: 'Hipermétrope', reason: 'Ideal para francotiradores a largo alcance' }, { family: 'Alternancia', reason: 'Premia combinar ramas elementales' }],
  },
  // 10: Sadida
  10: {
    standard: [
      { family: 'Ruina', reason: 'Potencia venenos y daños indirectos' },
      { family: 'Altruismo', reason: 'Aumenta curas y escudos de muñecas' },
      { family: 'Longitud', reason: 'Rinde a distancia con muñecas y árboles' },
      { family: 'Armadura Pesada', reason: 'Más escudos en rol soporte/protector' },
    ],
    epic: [{ family: 'Precisión quirúrgica', reason: 'Top en Sadida soporte/curador' }, { family: 'Elementalismo', reason: 'Versatilidad para venenos y apoyo' }],
    relic: [{ family: 'Salvación', reason: 'Muy sólida en curas y soporte' }, { family: 'Alternancia', reason: 'Buena en Sadida DPT multi-elemento' }],
  },
  // 11: Sacrógrito
  11: {
    standard: [
      { family: 'Crítico berserker', reason: 'Aprovecha pelear bajo de PdV (berserker)' },
      { family: 'Wakfu berserker', reason: 'Daños y recursos al bajar de vida' },
      { family: 'Tenacidad', reason: 'Aguante extra en primera línea' },
      { family: 'Emboscada', reason: 'Daño directo en cuerpo a cuerpo' },
    ],
    epic: [{ family: 'Furia', reason: 'Muy fuerte para Sacrógrito berserker' }, { family: 'Salud de hierro', reason: 'Potencia vida máxima y tanqueo' }],
    relic: [{ family: 'Sangre del Martirio', reason: 'Diseñada para jugabilidad berserker' }, { family: 'Cara-a-cara', reason: 'Sólida en melé constante' }],
  },
  // 12: Pandawa
  12: {
    standard: [
      { family: 'Determinación', reason: 'Aguante frente a focos en primera línea' },
      { family: 'Bloqueo', reason: 'Mejora placaje para mantener jefes fijos' },
      { family: 'Tenacidad', reason: 'Resistencia y supervivencia al posicionar' },
      { family: 'Emboscada', reason: 'Útil en Pandawa off-tank / DPT melé' },
    ],
    epic: [{ family: 'Pilar', reason: 'Estándar de oro para Pandawa tanque/posicionador' }, { family: 'Ciencia del Posicionamiento', reason: 'Sinergia directa con mover aliados y enemigos' }],
    relic: [{ family: 'Robusto', reason: 'Aguante puro al cargar y tanquear' }, { family: 'Guardia Levantada', reason: 'Protección extra al terminar turno' }],
  },
  // 13: Tymador
  13: {
    standard: [
      { family: 'Ruina', reason: 'Multiplica el daño indirecto de muros y explosiones de bombas' },
      { family: 'Frenesí', reason: 'Escala daño en turnos con varios hechizos/disparos' },
      { family: 'Emboscada alejada', reason: 'Fuerte para disparos a distancia en Huidizo' },
      { family: 'Influjo', reason: 'Crítico estable para disparos y ráfagas' },
    ],
    epic: [{ family: 'Brutalidad', reason: 'Aumenta daño directo e indirecto en burst' }, { family: 'Elementalismo', reason: 'Versátil al combinar fuego, tierra y aire' }],
    relic: [{ family: 'Alternancia', reason: 'Premia combinar ramas elementales del Tymador' }, { family: 'Exceso', reason: 'Burst alto en turnos de detonación' }],
  },
  // 14: Zobal
  14: {
    standard: [
      { family: 'Emboscada', reason: 'Daño fuerte con Máscara Psicópata en melé' },
      { family: 'Media vuelta', reason: 'Aprovecha la movilidad para golpear por la espalda' },
      { family: 'Armadura Pesada', reason: 'Potencia escudos en rol soporte' },
      { family: 'Frenesí', reason: 'Escala combos rápidos de Zobal' },
    ],
    epic: [{ family: 'Brutalidad', reason: 'Aumenta burst en melé' }, { family: 'Anatomía', reason: 'Top si juegas por la espalda' }],
    relic: [{ family: 'Cara-a-cara', reason: 'Gran rendimiento en melé' }, { family: 'Alternancia', reason: 'Premia rotaciones multi-elemento' }],
  },
  // 15: Uginak
  15: {
    standard: [
      { family: 'Emboscada', reason: 'Presión constante en melé sobre la presa' },
      { family: 'Ruina', reason: 'Refuerza venenos y desgastes sobre la presa' },
      { family: 'Combate Cercano', reason: 'Fuerte al pelear pegado al objetivo' },
      { family: 'Tenacidad', reason: 'Aguante en cuerpo a cuerpo' },
    ],
    epic: [{ family: 'Brutalidad', reason: 'Daño consistente en melé' }, { family: 'Furia', reason: 'Sube ritmo agresivo' }],
    relic: [{ family: 'Cara-a-cara', reason: 'Hecha para acosar cuerpo a cuerpo' }, { family: 'Robusto', reason: 'Buena opción en Uginak off-tank' }],
  },
  // 16: Steamer
  16: {
    standard: [
      { family: 'Longitud', reason: 'Muy fuerte para disparos de Stasis a distancia' },
      { family: 'Ruina', reason: 'Potencia torretas y daños indirectos' },
      { family: 'Frenesí', reason: 'Aumenta daño en turnos de ráfaga' },
      { family: 'Armadura Pesada', reason: 'Refuerza escudos en Steamer soporte/tanque' },
    ],
    epic: [{ family: 'Brutalidad', reason: 'Maximiza el daño de Stasis' }, { family: 'Pacto Wakfu', reason: 'Saca partido al alto consumo de PW' }],
    relic: [{ family: 'Stasificación', reason: 'Sinergia directa con daño Stasis' }, { family: 'Hipermétrope', reason: 'Excelente a largo alcance' }],
  },
  // 18: Selotrop
  18: {
    standard: [
      { family: 'Longitud', reason: 'Disparos a través de portales a distancia' },
      { family: 'Frenesí', reason: 'Escala ráfagas al encadenar hechizos por portales' },
      { family: 'Influjo', reason: 'Más crítico en turnos de exaltación' },
      { family: 'Emboscada alejada', reason: 'Potencia ataques lejanos con portal' },
    ],
    epic: [{ family: 'Brutalidad', reason: 'Daños finales en ráfagas por portal' }, { family: 'Ciencia del Posicionamiento', reason: 'Aprovecha la gran movilidad de portales' }],
    relic: [{ family: 'Alternancia', reason: 'Premia combinar ramas elementales' }, { family: 'Hipermétrope', reason: 'Ideal para ataques largos a través de portales' }],
  },
  // 19: Hipermago
  19: {
    standard: [
      { family: 'Frenesí', reason: 'El Hipermago encadena muchos hechizos con BC' },
      { family: 'Influjo', reason: 'Crítico consistente para hechizos de Luz' },
      { family: 'Longitud', reason: 'Fuerte a distancia con runas elementales' },
      { family: 'Balanza crítica', reason: 'Aprovecha el alto crítico natural de la clase' },
    ],
    epic: [{ family: 'Elementalismo', reason: 'Hecha a medida para usar los 4 elementos' }, { family: 'Brutalidad', reason: 'Multiplica tus turnos de Luz' }],
    relic: [{ family: 'Alternancia', reason: 'Sinergia perfecta al alternar elementos cada turno' }, { family: 'Arma de Luz', reason: 'Refuerza el ciclo de Luz y BC' }],
  },
  // 20: Belíade
  20: {
    standard: [
      { family: 'Frenesí', reason: 'Escala combos rápidos en danza y ataques' },
      { family: 'Influjo', reason: 'Sube crítico para daño y apoyo' },
      { family: 'Altruismo', reason: 'Potencia curas y escudos en rol soporte' },
      { family: 'Media vuelta', reason: 'Aprovecha su movilidad para posicionarse' },
    ],
    epic: [{ family: 'Brutalidad', reason: 'Daños finales en ráfagas' }, { family: 'Ciencia del Posicionamiento', reason: 'Sinergia con movilidad y desplazamientos' }],
    relic: [{ family: 'Alternancia', reason: 'Premia combinar elementos' }, { family: 'Confianza', reason: 'Consistencia en turnos de soporte/daño' }],
  },
};

/** Fallback / complementary picks by build role when no class is selected or to fill out recommendations. */
const ROLE_SUBS: Record<ClassRoleKey, { standard: SublimationPick[]; epic: SublimationPick[]; relic: SublimationPick[] }> = {
  damage: {
    standard: [
      { family: 'Frenesí', reason: 'Escala daños finales por cada hechizo lanzado' },
      { family: 'Influjo', reason: 'Aumenta golpe crítico turno a turno' },
      { family: 'Devastación', reason: 'Aporta dominio elemental y golpe crítico' },
      { family: 'Ruina', reason: 'Ideal si tu clase usa venenos, bombas o daño indirecto' },
    ],
    epic: [{ family: 'Brutalidad', reason: 'Daños finales directos en DPT' }, { family: 'Concentración Elemental', reason: 'Sube el daño en tu elemento principal' }],
    relic: [{ family: 'Alternancia', reason: 'Muy fuerte al usar 2 o más elementos' }, { family: 'Exceso', reason: 'Potencia turnos de ráfaga' }],
  },
  healing: {
    standard: [
      { family: 'Altruismo', reason: 'Aumenta directamente las curas realizadas' },
      { family: 'Cicatrización', reason: 'Refuerza curas sostenidas al equipo' },
      { family: 'Mano aliada', reason: 'Más apoyo y protección para aliados' },
      { family: 'Última cura', reason: 'Curas extra cuando el equipo baja de vida' },
    ],
    epic: [{ family: 'Precisión quirúrgica', reason: 'La referencia principal para curadores' }, { family: 'Abnegación', reason: 'Prioriza curas y sostén' }],
    relic: [{ family: 'Salvación', reason: 'Curas de emergencia para el grupo' }, { family: 'Confianza', reason: 'Curas estables cada turno' }],
  },
  defensive: {
    standard: [
      { family: 'Determinación', reason: 'Sube resistencias al recibir golpes' },
      { family: 'Tenacidad', reason: 'Más aguante en primera línea' },
      { family: 'Bloqueo', reason: 'Mejora placaje para fijar enemigos' },
      { family: 'Armadura Pesada', reason: 'Refuerza escudos y armaduras' },
    ],
    epic: [{ family: 'Pilar', reason: 'La mejor épica para tanquear en grupo' }, { family: 'Salud de hierro', reason: 'Aumenta PdV y supervivencia' }],
    relic: [{ family: 'Robusto', reason: 'Aguante directo en primera línea' }, { family: 'Guardia Levantada', reason: 'Protección extra al cerrar turno' }],
  },
  support: {
    standard: [
      { family: 'Armadura Pesada', reason: 'Más armadura para proteger aliados' },
      { family: 'Mano aliada', reason: 'Potencia el apoyo al equipo' },
      { family: 'Altruismo', reason: 'Mejora curas y sostén secundario' },
      { family: 'Determinación', reason: 'Mantiene vivo al soporte en combates largos' },
    ],
    epic: [{ family: 'Precisión quirúrgica', reason: 'Versátil para curas y escudos' }, { family: 'Pilar', reason: 'Protege aliados cercanos' }],
    relic: [{ family: 'Salvación', reason: 'Apoyo clave en momentos críticos' }, { family: 'Confianza', reason: 'Estabilidad turno a turno' }],
  },
};

function normalizeFamily(name: string): string {
  return name.replace(/\s+(I|II|III)$/, '').trim().toLowerCase();
}

function tierRank(name: string): number {
  if (name.endsWith(' III')) return 3;
  if (name.endsWith(' II')) return 2;
  if (name.endsWith(' I')) return 1;
  return 0;
}

function resolvePicks(
  picks: SublimationPick[],
  pool: SublimationItem[],
  maxCount: number,
): ResolvedSublimationRec[] {
  const byFamily = new Map<string, SublimationItem>();
  for (const sub of pool) {
    const key = normalizeFamily(sub.name);
    const prev = byFamily.get(key);
    if (!prev || tierRank(sub.name) > tierRank(prev.name)) {
      byFamily.set(key, sub);
    }
  }
  const seen = new Set<string>();
  const out: ResolvedSublimationRec[] = [];
  for (const pick of picks) {
    const key = pick.family.trim().toLowerCase();
    if (seen.has(key)) continue;
    const exact = pool.find(s => s.name.toLowerCase() === key);
    const matched = exact ?? byFamily.get(key);
    if (!matched) continue;
    seen.add(key);
    out.push({ sub: matched, family: pick.family, reason: pick.reason });
    if (out.length >= maxCount) break;
  }
  return out;
}

const VALID_ROLES = new Set<ClassRoleKey>(['damage', 'healing', 'defensive', 'support']);

function primaryRole(jobId: number | undefined, roles?: string[]): ClassRoleKey {
  for (const r of roles ?? []) {
    if (VALID_ROLES.has(r as ClassRoleKey)) return r as ClassRoleKey;
  }
  const mech = classMechanic(jobId);
  return mech?.roleOrder[0] ?? 'damage';
}

const ROLE_LABELS: Record<ClassRoleKey, string> = {
  damage: 'DPT',
  healing: 'Curación',
  defensive: 'Tanque',
  support: 'Soporte',
};

/**
 * Computes class + role recommended sublimations (standard parchments, epic, relic),
 * resolved against the actual `sublimations` catalog so every pick is real and clickable.
 */
export function recommendedSublimations(
  jobId: number | undefined,
  roles: string[] | undefined,
  sublimations: SublimationItem[],
): SublimationRecommendations {
  const role = primaryRole(jobId, roles);
  const mech = classMechanic(jobId);
  const plan = mech?.roles[role];
  const roleLabel = plan?.label ?? ROLE_LABELS[role];

  const sig = jobId !== undefined ? CLASS_SIGNATURE_SUBS[jobId] : undefined;
  const roleDef = ROLE_SUBS[role];

  // If the player chose a non-default role (e.g. Healing/Defensive on a normally DPT class),
  // prioritize role picks first, then class signature picks; otherwise class signature first.
  const isDefaultRole = !mech || mech.roleOrder[0] === role;
  const stdPicks = isDefaultRole
    ? [...(sig?.standard ?? []), ...roleDef.standard]
    : [...roleDef.standard, ...(sig?.standard ?? [])];
  const epicPicks = isDefaultRole
    ? [...(sig?.epic ?? []), ...roleDef.epic]
    : [...roleDef.epic, ...(sig?.epic ?? [])];
  const relicPicks = isDefaultRole
    ? [...(sig?.relic ?? []), ...roleDef.relic]
    : [...roleDef.relic, ...(sig?.relic ?? [])];

  const stdPool = sublimations.filter(s => !s.epic && !s.relic);
  const epicPool = sublimations.filter(s => Boolean(s.epic));
  const relicPool = sublimations.filter(s => Boolean(s.relic));

  return {
    roleLabel,
    standard: resolvePicks(stdPicks, stdPool, 6),
    epic: resolvePicks(epicPicks, epicPool, 3),
    relic: resolvePicks(relicPicks, relicPool, 3),
  };
}
