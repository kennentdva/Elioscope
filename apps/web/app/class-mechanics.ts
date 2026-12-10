/**
 * Core class mechanics and role-oriented build profiles for all 19 Wakfu 1.94 classes.
 * Drives the Armador's mastery valuation (e.g. Tymador's melee/distance conversion), default
 * role order, priorities, and concise class guidance per role.
 */
export type Reach = 'melee' | 'distance';
export type ClassRoleKey = 'damage' | 'healing' | 'defensive' | 'support';
export type ClassExtraKey = 'mastery_rear' | 'mastery_critical' | 'mastery_berserk' | 'mastery_heal';
export type ClassPriorityKey = 'mastery' | 'resistance' | 'hp' | 'critical' | 'range' | 'dodge' | 'tackle' | 'initiative' | 'wp';

export type ClassRolePlan = {
  label: string;
  reach: Reach;
  extras: ClassExtraKey[];
  priorities: ClassPriorityKey[];
  note: string;
};

export type ClassMechanic = {
  id: number;
  name: string;
  summary: string;
  /** Roles in recommended order for this class (first is the default when picking the class). */
  roleOrder: ClassRoleKey[];
  roles: Partial<Record<ClassRoleKey, ClassRolePlan>>;
  /** Innate mastery conversion that makes the opposite reach count for elemental hits (Tymador). */
  alternateMastery?: Record<Reach, 'mastery_melee' | 'mastery_distance'>;
  stance?: Record<Reach, string>;
};

const ALL_CLASS_MECHANICS: ClassMechanic[] = [
  {
    id: 1,
    name: 'Glifos, Armaduras y Escudos',
    summary: 'Protege al grupo con armaduras y glifos, reduce daños y fija enemigos en primera línea.',
    roleOrder: ['defensive', 'support', 'damage'],
    roles: {
      defensive: {
        label: 'Tanque / Placador',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'tackle', 'wp'],
        note: 'Prioriza resistencia, PdV, placaje para fijar al jefe y PW para armaduras y glifos.',
      },
      support: {
        label: 'Soporte / Armaduras',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'wp', 'mastery'],
        note: 'Sostiene al grupo con escudos, glifos y PA extra; necesita aguante y PW.',
      },
      damage: {
        label: 'DPT Glifos',
        reach: 'melee',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'resistance', 'hp', 'critical'],
        note: 'Explota glifos en melé y zona sin perder aguante en primera línea.',
      },
    },
  },
  {
    id: 2,
    name: 'Invocaciones y Forma Dragón',
    summary: 'Sus invocaciones heredan tu dominio más alto; en Forma Dragón refuerza daño, curas o armadura.',
    roleOrder: ['damage', 'healing', 'support', 'defensive'],
    roles: {
      damage: {
        label: 'DPT Invocaciones / Dragón',
        reach: 'distance',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'critical', 'resistance', 'hp'],
        note: 'Tus invocaciones escalan con tu mejor dominio; distancia y crítico potencian a ambos.',
      },
      healing: {
        label: 'Curación / Armadura',
        reach: 'distance',
        extras: ['mastery_heal'],
        priorities: ['mastery', 'resistance', 'hp', 'range'],
        note: 'Curas y escudos a distancia apoyados por invocaciones y Forma Dragón.',
      },
      support: {
        label: 'Soporte / Boosts',
        reach: 'distance',
        extras: [],
        priorities: ['resistance', 'hp', 'mastery', 'initiative'],
        note: 'Aporta PA, daños y control con invocaciones; iniciativa para actuar antes que tu DPT.',
      },
      defensive: {
        label: 'Off-tank Dragón',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'tackle', 'mastery'],
        note: 'Aguante cuerpo a cuerpo con armaduras y bloqueo junto a sus criaturas.',
      },
    },
  },
  {
    id: 3,
    name: 'Filones, Perforatroz y Retiro de PM',
    summary: 'Aprovecha Filones para potenciar hechizos, retira PM/resistencias y en Perforatroz aguanta en melé.',
    roleOrder: ['damage', 'support', 'defensive', 'healing'],
    roles: {
      damage: {
        label: 'DPT Filones / Perforatroz',
        reach: 'melee',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'critical', 'resistance', 'hp'],
        note: 'Fuerte en Perforatroz (melé) o a distancia sobre Filones; el crítico multiplica su burst.',
      },
      support: {
        label: 'Soporte / Retiro PM',
        reach: 'distance',
        extras: [],
        priorities: ['resistance', 'hp', 'range', 'initiative'],
        note: 'Retira PM y resistencias desde lejos; alcance e iniciativa ayudan a controlar turnos.',
      },
      defensive: {
        label: 'Tanque Perforatroz',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'tackle', 'wp'],
        note: 'En Perforatroz aguanta en primera línea y bloquea enemigos con placaje.',
      },
      healing: {
        label: 'Soporte / Curas',
        reach: 'distance',
        extras: ['mastery_heal'],
        priorities: ['mastery', 'resistance', 'hp', 'range'],
        note: 'Cura y asiste desde retaguardia aprovechando alcance y dominio cura.',
      },
    },
  },
  {
    id: 4,
    name: 'Espalda, Hemorragia y Trampas',
    summary: 'Castiga por la espalda con golpes críticos, Hemorragia e invisibilidad; necesita esquiva para rodear.',
    roleOrder: ['damage', 'defensive'],
    roles: {
      damage: {
        label: 'DPT Espalda / Crítico',
        reach: 'melee',
        extras: ['mastery_rear', 'mastery_critical'],
        priorities: ['mastery', 'critical', 'dodge', 'resistance'],
        note: 'Maximiza espalda y crítico en melé, con esquiva para colocarse detrás del objetivo.',
      },
      defensive: {
        label: 'Off-tank / Evasión',
        reach: 'melee',
        extras: ['mastery_critical'],
        priorities: ['resistance', 'hp', 'mastery', 'dodge'],
        note: 'Mantiene aguante en cuerpo a cuerpo apoyado en robo de vida y movilidad.',
      },
    },
  },
  {
    id: 5,
    name: 'Esfera, Reloj de Arena y PA',
    summary: 'La Esfera amplifica su movilidad y flujo de PA/PW; destaca en burst a distancia y soporte de PA.',
    roleOrder: ['damage', 'support', 'defensive', 'healing'],
    roles: {
      damage: {
        label: 'DPT Distancia / Burst',
        reach: 'distance',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'critical', 'wp', 'resistance'],
        note: 'Combos de alto consumo alrededor de la Esfera: prioriza dominio, crítico y PW.',
      },
      support: {
        label: 'Soporte PA / Posicionador',
        reach: 'distance',
        extras: ['mastery_critical'],
        priorities: ['resistance', 'hp', 'wp', 'initiative'],
        note: 'Da PA y reposiciona el tablero; iniciativa y PW marcan el ritmo del turno.',
      },
      defensive: {
        label: 'Control resistente',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'wp', 'mastery'],
        note: 'Variante con más aguante para controlar zona cerca de la Esfera.',
      },
      healing: {
        label: 'Soporte / Sustain',
        reach: 'distance',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'resistance', 'hp', 'wp'],
        note: 'Mantiene soporte de PA y daño controlado a distancia.',
      },
    },
  },
  {
    id: 6,
    name: 'Tarot, Suerte y Pulgas',
    summary: 'Escala directamente con golpe crítico y cartas de Tarot; sus Pulgas curan y golpean en cadena.',
    roleOrder: ['damage', 'healing', 'support', 'defensive'],
    roles: {
      damage: {
        label: 'DPT Crítico',
        reach: 'melee',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'critical', 'resistance', 'hp'],
        note: 'Su kit gira en torno al crítico; prioriza % crítico y dominio en melé o media distancia.',
      },
      healing: {
        label: 'Curación Pulgas / Crítico',
        reach: 'melee',
        extras: ['mastery_critical', 'mastery_heal'],
        priorities: ['mastery', 'critical', 'resistance', 'hp'],
        note: 'Las Pulgas y curas aprovechan tanto dominio cura como golpes críticos.',
      },
      support: {
        label: 'Soporte / Tarot',
        reach: 'melee',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'resistance', 'hp', 'critical'],
        note: 'Aporta buffs, resurrección y curas sin renunciar al daño crítico.',
      },
      defensive: {
        label: 'Bruiser Crítico',
        reach: 'melee',
        extras: ['mastery_critical'],
        priorities: ['resistance', 'hp', 'mastery', 'critical'],
        note: 'Primera línea con aguante y curas apoyadas en crítico.',
      },
    },
  },
  {
    id: 7,
    name: 'Contra Natura (Curas ↔ Daños)',
    summary: 'Contra Natura invierte curas en daño y viceversa; sus marcas y curas sostienen a todo el equipo.',
    roleOrder: ['healing', 'damage', 'support', 'defensive'],
    roles: {
      healing: {
        label: 'Sanador principal',
        reach: 'distance',
        extras: ['mastery_heal'],
        priorities: ['mastery', 'resistance', 'hp', 'range'],
        note: 'Maximiza dominio elemental + cura a distancia con buen alcance y resistencias.',
      },
      damage: {
        label: 'DPT Contra Natura',
        reach: 'distance',
        extras: ['mastery_heal'],
        priorities: ['mastery', 'critical', 'resistance', 'range'],
        note: 'Alterna daño y curas con Contra Natura; distancia y alcance le dan seguridad.',
      },
      support: {
        label: 'Soporte / Marcas',
        reach: 'distance',
        extras: ['mastery_heal'],
        priorities: ['resistance', 'hp', 'range', 'initiative'],
        note: 'Limpia estados, da PA/daños y cura; iniciativa para preparar al equipo.',
      },
      defensive: {
        label: 'Sanador resistente',
        reach: 'distance',
        extras: ['mastery_heal'],
        priorities: ['resistance', 'hp', 'mastery', 'range'],
        note: 'Prioriza sobrevivir a los golpes del jefe para no dejar al grupo sin curas.',
      },
    },
  },
  {
    id: 8,
    name: 'Concentración, Posturas y Melé Puro',
    summary: 'Acumula Concentración y usa Posturas para bursts en melé, con opción sólida de off-tank.',
    roleOrder: ['damage', 'defensive', 'support', 'healing'],
    roles: {
      damage: {
        label: 'DPT Melé Burst',
        reach: 'melee',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'critical', 'resistance', 'hp'],
        note: 'Melé puro con crítico y suficiente resistencia para aguantar el cuerpo a cuerpo.',
      },
      defensive: {
        label: 'Off-tank / Placador',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'tackle', 'mastery'],
        note: 'Aguanta en primera línea con armadura propia y placaje sin perder presión.',
      },
      support: {
        label: 'Bruiser / Boost',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'mastery', 'tackle'],
        note: 'Aporta potencia al grupo y controla enemigos cuerpo a cuerpo.',
      },
      healing: {
        label: 'Sustain Melé',
        reach: 'melee',
        extras: [],
        priorities: ['mastery', 'hp', 'resistance'],
        note: 'Combina aguante y daño sostenido en melé.',
      },
    },
  },
  {
    id: 9,
    name: 'Balizas, Precisión y Alcance',
    summary: 'Gana daños y críticos a larga distancia con Precisión y Balizas; el alcance es su principal ventaja.',
    roleOrder: ['damage', 'support', 'defensive'],
    roles: {
      damage: {
        label: 'DPT Distancia / Crítico',
        reach: 'distance',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'critical', 'range', 'resistance'],
        note: 'Prioriza distancia, crítico y alcance para golpear siempre fuera de peligro.',
      },
      support: {
        label: 'Retiro PM / Balizas',
        reach: 'distance',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'range', 'resistance', 'initiative'],
        note: 'Controla el mapa con balizas y retiro de PM/alcance desde lejos.',
      },
      defensive: {
        label: 'Distancia segura',
        reach: 'distance',
        extras: ['mastery_critical'],
        priorities: ['resistance', 'hp', 'mastery', 'range'],
        note: 'Mantiene alcance y daño sumando resistencias para mazmorras exigentes.',
      },
    },
  },
  {
    id: 10,
    name: 'Muñecas, Venenos y Armadura/Cura',
    summary: 'Controla el mapa con Muñecas, retira resistencias/PM y combina curas con escudos a distancia.',
    roleOrder: ['healing', 'support', 'damage', 'defensive'],
    roles: {
      healing: {
        label: 'Sanador / Armaduras',
        reach: 'distance',
        extras: ['mastery_heal'],
        priorities: ['mastery', 'resistance', 'hp', 'range'],
        note: 'Curas y escudos a distancia; alcance y resistencias son la base.',
      },
      support: {
        label: 'Soporte / Retiro Res. y PM',
        reach: 'distance',
        extras: ['mastery_heal'],
        priorities: ['resistance', 'hp', 'range', 'initiative'],
        note: 'Baja resistencias enemigas y protege aliados; iniciativa para abrir turno.',
      },
      damage: {
        label: 'DPT Venenos / Distancia',
        reach: 'distance',
        extras: [],
        priorities: ['mastery', 'resistance', 'hp', 'range'],
        note: 'Daño sostenido a distancia con venenos y muñecas.',
      },
      defensive: {
        label: 'Soporte resistente',
        reach: 'distance',
        extras: [],
        priorities: ['resistance', 'hp', 'mastery', 'range'],
        note: 'Prioriza resistencias y PdV para aguantar mientras sus muñecas controlan.',
      },
    },
  },
  {
    id: 11,
    name: 'Furia, Berserk y Armadura por PdV',
    summary: 'Aumenta su daño al bajar de 50 % PdV (Berserk) y sus armaduras escalan con sus PdV máximos.',
    roleOrder: ['defensive', 'damage', 'support', 'healing'],
    roles: {
      defensive: {
        label: 'Tanque / Posicionador',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'tackle', 'wp'],
        note: 'Tanque de referencia: máxima resistencia, PdV para armadura y placaje para fijar enemigos.',
      },
      damage: {
        label: 'DPT Berserk Melé',
        reach: 'melee',
        extras: ['mastery_berserk'],
        priorities: ['mastery', 'hp', 'resistance', 'critical'],
        note: 'Dominio berserk y PdV altos potencian tanto el daño bajo 50 % como sus escudos.',
      },
      support: {
        label: 'Posicionador / Sacrificio',
        reach: 'melee',
        extras: ['mastery_berserk'],
        priorities: ['resistance', 'hp', 'tackle', 'mastery'],
        note: 'Protege aliados con Sacrificio y reposiciona el mapa; necesita PdV y resistencias.',
      },
      healing: {
        label: 'Sustain Berserk',
        reach: 'melee',
        extras: ['mastery_berserk'],
        priorities: ['mastery', 'hp', 'resistance'],
        note: 'Aprovecha robo de vida y escudos manteniéndose en rango berserk.',
      },
    },
  },
  {
    id: 12,
    name: 'Tonel, Portar/Lanzar y Achispado',
    summary: 'Posicionador clave (porta y lanza aliados/enemigos); gestiona Achispado para tanquear o golpear.',
    roleOrder: ['defensive', 'support', 'damage', 'healing'],
    roles: {
      defensive: {
        label: 'Tanque / Posicionador',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'tackle', 'initiative'],
        note: 'Iniciativa para colocar monstruos antes que tus DPT, más resistencia, PdV y placaje.',
      },
      support: {
        label: 'Posicionador / Soporte',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'initiative', 'tackle'],
        note: 'Organiza el tablero y limpia estados; prioriza aguante e iniciativa.',
      },
      damage: {
        label: 'DPT Melé / Tonel',
        reach: 'melee',
        extras: [],
        priorities: ['mastery', 'resistance', 'hp', 'critical'],
        note: 'Daño en zona y melé conservando aguante en primera línea.',
      },
      healing: {
        label: 'Soporte / Curas',
        reach: 'melee',
        extras: ['mastery_heal'],
        priorities: ['mastery', 'resistance', 'hp'],
        note: 'Curas de apoyo con tonel y aguante cuerpo a cuerpo.',
      },
    },
  },
  {
    id: 13,
    name: 'Maestro de la distracción',
    // Maestro de la distracción (Wakfu 1.94). Conversion occurs before the elemental hit.
    // https://methodwakfu.com/bien-debuter/la-classe-roublard/
    summary: 'Alterna entre Ruin y Huidizo convirtiendo melé y distancia en el golpe elemental, además de jugar muros de bombas.',
    roleOrder: ['damage', 'defensive'],
    alternateMastery: { melee: 'mastery_distance', distance: 'mastery_melee' },
    stance: { melee: 'Ruin', distance: 'Huidizo' },
    roles: {
      damage: {
        label: 'DPT Huidizo / Ruin',
        reach: 'distance',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'critical', 'resistance', 'hp'],
        note: 'Aprovecha tanto melé como distancia para el golpe elemental; suma crítico y aguante.',
      },
      defensive: {
        label: 'Bruiser / Bombas',
        reach: 'melee',
        extras: ['mastery_critical'],
        priorities: ['resistance', 'hp', 'mastery', 'critical'],
        note: 'Más aguante para sostener muros de bombas y turnos en Ruin.',
      },
    },
  },
  {
    id: 14,
    name: 'Máscaras (Psicópata, Cobarde, Clásico)',
    summary: 'Cambia de máscara entre daño melé/espalda (Psicópata), curas/distancia (Cobarde) o escudos/placaje (Clásico).',
    roleOrder: ['damage', 'healing', 'support', 'defensive'],
    roles: {
      damage: {
        label: 'DPT Psicópata Espalda',
        reach: 'melee',
        extras: ['mastery_rear', 'mastery_critical'],
        priorities: ['mastery', 'critical', 'dodge', 'resistance'],
        note: 'Con Máscara Psicópata brilla en melé por la espalda con crítico y esquiva.',
      },
      healing: {
        label: 'Sanador Cobarde',
        reach: 'distance',
        extras: ['mastery_heal'],
        priorities: ['mastery', 'resistance', 'hp', 'range'],
        note: 'Con Máscara Cobarde cura y empuja a distancia con dominio cura.',
      },
      support: {
        label: 'Soporte / Armaduras y Retiro Res.',
        reach: 'distance',
        extras: ['mastery_heal'],
        priorities: ['resistance', 'hp', 'mastery', 'dodge'],
        note: 'Mezcla armaduras, curas, resurrección y retiro de resistencias.',
      },
      defensive: {
        label: 'Tanque Clásico',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'tackle', 'dodge'],
        note: 'Con Máscara Clásico aguanta en primera línea y genera armadura.',
      },
    },
  },
  {
    id: 15,
    name: 'Rabia, Presa y Venenos en Melé',
    summary: 'Persigue a su Presa cuerpo a cuerpo aplicando venenos y reduciendo daños con Rabia.',
    roleOrder: ['damage', 'defensive', 'healing'],
    roles: {
      damage: {
        label: 'DPT Melé / Presa',
        reach: 'melee',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'critical', 'resistance', 'hp'],
        note: 'Presión constante en melé sobre su Presa; prioriza dominio, crítico y aguante.',
      },
      defensive: {
        label: 'Tanque / Placador',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'tackle', 'mastery'],
        note: 'Aprovecha Rabia y robos de vida para tanquear y fijar enemigos con placaje.',
      },
      healing: {
        label: 'Sustain Melé',
        reach: 'melee',
        extras: [],
        priorities: ['mastery', 'hp', 'resistance'],
        note: 'Autosustain en cuerpo a cuerpo mediante robo de vida y venenos.',
      },
    },
  },
  {
    id: 16,
    name: 'Stasis, Torretas y Carriles',
    summary: 'Los hechizos de Stasis usan tu mayor dominio elemental; alterna DPT distancia/torretas o tanque melé.',
    roleOrder: ['damage', 'defensive', 'support'],
    roles: {
      damage: {
        label: 'DPT Distancia / Stasis',
        reach: 'distance',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'critical', 'resistance', 'wp'],
        note: 'Stasis toma tu mayor dominio elemental; prioriza distancia, crítico y PW para la torreta.',
      },
      defensive: {
        label: 'Tanque / Bloques',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'tackle', 'wp'],
        note: 'Protege aliados con bloques, armadura y placaje en melé.',
      },
      support: {
        label: 'Soporte / Carriles y Armadura',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'wp', 'mastery'],
        note: 'Da movilidad con carriles y escudos; prioriza aguante y PW.',
      },
    },
  },
  {
    id: 18,
    name: 'Portales y Exaltación / Serenidad',
    summary: 'Sus Portales extienden alcance y amplifican daño; alterna Exaltación (daño) y Serenidad (curas/soporte).',
    roleOrder: ['damage', 'healing', 'support'],
    roles: {
      damage: {
        label: 'DPT Portales / Distancia',
        reach: 'distance',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'critical', 'wp', 'resistance'],
        note: 'Aprovecha Portales y Exaltación a distancia; prioriza dominio, crítico y PW.',
      },
      healing: {
        label: 'Serenidad / Curas',
        reach: 'distance',
        extras: ['mastery_heal'],
        priorities: ['mastery', 'resistance', 'hp', 'wp'],
        note: 'En Serenidad cura a través de portales manteniendo buena reserva de PW.',
      },
      support: {
        label: 'Posicionador / Portales',
        reach: 'distance',
        extras: [],
        priorities: ['resistance', 'hp', 'wp', 'initiative'],
        note: 'Abre rutas para el equipo con portales; iniciativa y PW facilitan el primer turno.',
      },
    },
  },
  {
    id: 19,
    name: 'Runas, Brisa Cuadramental y Corazón de Fuego',
    summary: 'Encadena los 4 elementos para cargar Brisa Cuadramental y activar Corazón de Fuego.',
    roleOrder: ['damage', 'support', 'healing', 'defensive'],
    roles: {
      damage: {
        label: 'DPT Corazón de Fuego',
        reach: 'melee',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'critical', 'resistance', 'hp'],
        note: 'Escala con dominio elemental y crítico para exprimir Corazón de Fuego.',
      },
      support: {
        label: 'Soporte / Runas',
        reach: 'distance',
        extras: [],
        priorities: ['resistance', 'hp', 'mastery', 'wp'],
        note: 'Aporta armaduras, curas de Luz y control de runas con buen aguante.',
      },
      healing: {
        label: 'Luz / Curas',
        reach: 'distance',
        extras: ['mastery_heal'],
        priorities: ['mastery', 'resistance', 'hp', 'critical'],
        note: 'Usa hechizos de Luz y Brisa Cuadramental para sostener al equipo.',
      },
      defensive: {
        label: 'Bruiser / Escudos',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'tackle', 'mastery'],
        note: 'Combina resistencias, PdV y armaduras de runas en melé.',
      },
    },
  },
  {
    id: 20,
    name: 'Compañero Dracónico, Bellaura y 6 Linajes',
    summary: 'Lucha junto a su dragón con 18 hechizos (sin baraja) y su Bellaura, cuyo efecto cambia según el Linaje.',
    roleOrder: ['damage', 'support', 'healing', 'defensive'],
    roles: {
      damage: {
        label: 'DPT Bellaura',
        reach: 'melee',
        extras: ['mastery_critical'],
        priorities: ['mastery', 'critical', 'resistance', 'hp'],
        note: 'Atrapa enemigos en la Bellaura con movilidad; prioriza dominio, crítico y aguante.',
      },
      support: {
        label: 'Posicionador / Linajes',
        reach: 'distance',
        extras: [],
        priorities: ['resistance', 'hp', 'dodge', 'initiative'],
        note: 'Mueve aliados y enemigos para activar la Bellaura; iniciativa y esquiva dan control.',
      },
      healing: {
        label: 'Linaje Curación / Aura',
        reach: 'distance',
        extras: ['mastery_heal'],
        priorities: ['mastery', 'resistance', 'hp', 'dodge'],
        note: 'Cura y sostiene aliados dentro de la Bellaura; esquiva para colocarte donde haga falta.',
      },
      defensive: {
        label: 'Primera línea / Aura',
        reach: 'melee',
        extras: [],
        priorities: ['resistance', 'hp', 'tackle', 'mastery'],
        note: 'Mantiene enemigos dentro del radio de la Bellaura con resistencia, PdV y placaje.',
      },
    },
  },
];

const classMechanics = new Map<number, ClassMechanic>(ALL_CLASS_MECHANICS.map(entry => [entry.id, entry]));

export function allClassMechanics(): readonly ClassMechanic[] {
  return ALL_CLASS_MECHANICS;
}

export function classMechanic(classId?: number): ClassMechanic | undefined {
  return classId === undefined ? undefined : classMechanics.get(classId);
}

export function classRolePlan(classId: number | undefined, role: ClassRoleKey): ClassRolePlan | undefined {
  return classMechanic(classId)?.roles[role];
}

export function classRecommendedRoles(classId?: number): ClassRoleKey[] {
  return classMechanic(classId)?.roleOrder ?? ['damage', 'healing', 'defensive', 'support'];
}
