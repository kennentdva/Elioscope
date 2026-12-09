# Plan: el personaje en el centro (hecho, sin commit)

Acordado con el dueño el 2026-12-09. **Hecho el mismo día, sin commit** (ver `CHANGELOG.md` › «Sin publicar»). La detección del personaje por el registro también está hecha (`fightCharacter`): solo sugiere, nunca cambia sola. Si continúas el trabajo (Claude, Codex, Gemini u otra IA), lee antes `AGENTS.md` y sigue este orden. Enseña al dueño los pasos 1 y 2 antes de seguir con el resto.

## El problema

La app gira alrededor de la **build**, que es un plan («Sacrógrito daño melé 182»), no un personaje. El dueño juega con 3 personajes de 8, en varias cuentas. Por eso hoy:

- **Oficios:** guarda un solo juego de niveles (`jobLevels` en el Workspace), y en Wakfu cada PJ tiene los suyos.
- **Inventario:** el inventario y las «recetas posibles» mezclan lo de todos los personajes.
- **Diario:** conoce los nombres de los personajes (vienen del registro), pero no los une a nada.
- **Libro:** tiene sus propios «conjuntos», aparte de las builds.
- **Guía:** depende de la «build activa», que se elige en otra pestaña.
- **Sesión de farmeo:** sube niveles de oficio sin saber de qué PJ son.

## El modelo acordado

```
Cuenta
 └─ Servidor
     ├─ Banco (compartido por los PJ de esa cuenta en ese servidor)
     └─ Personaje: nombre en el juego, clase, sexo, nivel
         ├─ Builds (una o varias)
         ├─ Oficios (niveles y bonos de XP: siempre por PJ)
         ├─ Inventario
         └─ Diario y sesiones de farmeo (se unen por su nombre en el registro)
Otras builds (sin personaje: para un amigo, teoría, Comunidad)
```

- **Builds sin dueño:** una build puede no tener personaje. Al crearla se elige «¿Para quién?», con un PJ o «Sin personaje».
  - Una build suelta se puede asignar después a un PJ.
  - Una build de PJ se puede duplicar como suelta.
- **Alcance escalonado:** donde haga falta saber «qué tengo», hay un selector **Este PJ · + Banco · Servidor · Cuenta**. Se usa en las recetas posibles, en la lista de compras y en el origen de cada pieza.
- **Libro:** se puede ver por PJ o por cuenta.
- **Detección del personaje (más adelante):** si el registro de un combate muestra **uno solo** de los PJ del dueño, se sugiere cambiar a él. Con multicuenta (varios PJ suyos en el combate) no se adivina; elige el jugador.

## Orden de trabajo

1. **Entidades y migración.**
   - Tipos nuevos: cuenta, servidor, personaje y banco. Lógica pura en un `*-logic.ts` con pruebas, datos ficticios.
   - Migración desde el Workspace actual: todas las builds pasan a «Otras builds», sin perder nada. Los `jobLevels`, `craftBonuses` y el inventario actuales se guardan para ofrecérselos al primer PJ que cree el dueño.
   - Campo nuevo: añadirlo al tipo de `builder-data.ts` **y** a `normalizeWorkspace` en `builder-logic.ts`.
2. **Selección del personaje.**
   - Selector de PJ en la barra superior, con su retrato (`WakfuClassPortrait` y `usePortraitBase` de `wakfu-skin.tsx`).
   - Marcapáginas con los PJ en la Guía (`guide-panel.tsx`).
3. **Inventario.** Lo que se lee con el lector o el OCR se guarda en un PJ o en el banco que elija el jugador.
4. **Oficios como la ventana del juego.** El dueño mandó una captura.
   - Columna izquierda:
     - el oficio seleccionado con su nivel, la barra de progreso y el bonus;
     - la lista agrupada en «Oficios de recolección» y «Oficios de artesanía», con icono y «Niv. N», y el seleccionado en dorado;
     - abajo, «Ordenar por nivel».
   - Derecha:
     - pestañas **Recetas / Cultivos**;
     - buscador, «Niv. Mín a Máx» y la casilla «Recetas posibles»;
     - tabla con Niv. ▲, icono grande del objeto, Nombre, Ingredientes (iconos con la cantidad en una esquina y una ✕ roja si falta o un ! naranja si falta en parte) y XP;
     - «N resultados» y paginación.
   - Añadir lo nuestro: XP con bonos (gremio, Booster, Turbo), el color de la regla 1.94 (completa, reducida o sin XP), la ganancia en kamas y la lista de compras con casillas.
   - La ilustración grande del oficio es arte de Ankama: solo si está en un CDN público; si no, el icono del oficio.
5. **Origen de cada pieza de la build:** drop (monstruo y mazmorra, de `monsterDrops.json` y `dungeons.json`), craft (oficio y nivel; si este PJ puede, qué ingredientes faltan), mercado (precio del Libro) o «ya la tienes» (según el alcance).

## Estado al dejarlo

- **Último commit:** incluye el aspecto de Wakfu (tema instalado, Guía como libro, mobs, ventanas, retrato) y la regla 1.94 de XP con bonos en Oficios. Ver `CHANGELOG.md` › «Sin publicar».
- **Sin publicar** como versión nueva. Publicar solo si el dueño lo pide (`AGENTS.md` §6).
