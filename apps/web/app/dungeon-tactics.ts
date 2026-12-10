import type { DungeonInfo } from './dungeon-guide-logic.ts';

export function dungeonTactics(dungeon: Pick<DungeonInfo, 'id'>) {
  if (dungeon.id !== 104) return undefined; // Donjon des Tropikes in the Wakassets dungeon index.
  return {
    reviewed: '2026-12-10',
    sources: 'Wakfu.Guide y WakfuLabs',
    steps: [
      { title: 'Prepara el turno de daño', detail: 'Si hay un Kokolérik, dale prioridad. Puede reanimar enemigos alineados y hacerte repetir el trabajo.' },
      { title: 'Quita la protección del jefe', detail: 'Busca un Nodkoko a punto de explotar. Cuenta desde la casilla donde terminará su movimiento: el jefe debe quedar a una o dos casillas y tus aliados, fuera de la explosión.' },
      { title: 'Ataca antes de que vuelva a jugar', detail: 'Reserva tus golpes fuertes para después de la explosión. Aprovecha la apertura antes de que el jefe empiece su siguiente turno y recupere la protección.' },
    ],
  };
}
