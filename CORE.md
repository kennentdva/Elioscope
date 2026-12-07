# Elioscope

Tactical Builder, Market Analytics & Live Overlay for Wakfu. Objetivo operativo de $0 al mes.

## Estructura

| Ruta | Responsabilidad |
| --- | --- |
| `packages/core` | Núcleo Rust nativo y WASM. Aquí vivirán FormulasEngine, BuildSolver, ConstraintRealityEngine, SlotBlueprintEngine, InventoryFirstSolver y LogParser (ES/EN/FR/PT). |
| `apps/web` | Constructor táctico en Next.js App Router, Tailwind y exportación estática para Cloudflare Pages, con motor WASM, IndexedDB, libro local y paleta Krosmoz Dark Tactical (`#0B0F17`). |
| `apps/desktop` | Cliente Windows Tauri v2 con la interfaz web empaquetada y lectura nativa bajo demanda del registro de Wakfu. |
| `scripts` | Ingesta de fuentes públicas y preparación de datos estáticos. |
| `supabase/migrations` | Migraciones SQL ordenadas. El esquema inicial conserva el histórico de precios y aplaza `ai_response_cache` para limitarse a 15 tablas. |

## Comandos

- `pnpm install --frozen-lockfile` instala las dependencias del workspace con Node.js 24 y pnpm 11.
- `pnpm test` ejecuta las pruebas de ingesta, catálogo del solver y lógica web/WASM (`scripts/*.test.ts` y `apps/web/app/*.test.ts`, 41 pruebas).
- `pnpm --filter @elioscope/web dev` levanta la interfaz web local en `http://localhost:3000` (empaquetando antes WASM y el índice `catalog-index.json` desde `apps/web/public/gamedata/`).
- `pnpm --filter @elioscope/web build` genera la exportación estática en `apps/web/out/`.
- `pnpm sync:ankama` genera un snapshot en `apps/web/public/gamedata/<version>/` a partir del CDN oficial. Incluye ingredientes y resultados por receta. El directorio de cada versión se publica localmente tras validar todas las descargas. El rollback estático consiste en volver a servir un snapshot anterior.
- `pnpm prepare:catalog 1.94.3.65` prepara `target/catalog-load/1.94.3.65/catalog.sql` y `report.json` sin conectarse a PostgreSQL. Complementa `items.json` con `jobsItems.json` del mismo parche y da prioridad a los datos de `items.json` cuando coinciden los IDs. El SQL se aplica tras la migración inicial con el rol de servicio o un rol equivalente. La carga actualiza el catálogo y activa el parche en una transacción. Mantiene las filas históricas referenciadas y conserva los metadatos de adquisición ajenos al indicador `craftable`.
- `pnpm prepare:solver 1.94.3.65 [revisiones.json] [mercado.json]` escribe el equipamiento analizado y los candidatos utilizables en `target/solver-catalog/<version>/catalog.json`. El archivo opcional de revisión contiene `version` e `items`, con `item_id`, `criteria` y `unique_group` por pieza. Usar `null` solo si se verificó que no existe una condición o familia aplicable. El archivo de mercado contiene `server` y `prices`, con `item_id` y `median_price_7d`; las piezas sin mediana quedan sin precio.
- `pnpm craft 9257 2` pide un plan de fabricación para dos Amuletos de Jalató Real usando la instantánea local y el núcleo WASM. Muestra en JSON los lotes en orden, faltantes por ID y existencias restantes. Admite un archivo opcional de opciones, seguido de la versión si se quiere fijar. Ejemplo de opciones: `{"inventory":{"1846":10},"buy":[],"recipe_choices":{"9257":9434}}`. La simulación no altera el inventario guardado. Tras cambios en el núcleo, recompilar primero con `pnpm --filter @elioscope/core build`.
- `pnpm ledger import movimientos.json` importa movimientos confirmados a SQLite local, separados por `server` y alias `profile`. `pnpm ledger report pandora principal units` ordena las ventas por unidades. Usar `revenue` para ordenar por kamas y añadir dos fechas ISO UTC para limitar el período (inicio incluido, fin excluido).
- `pnpm ledger preview-log <ruta> <servidor> <perfil> <AAAA-MM-DD> <zona>` extrae avisos agregados de venta del log en español y muestra los movimientos sin guardar nada. `pnpm ledger import-log` acepta los mismos argumentos y guarda los avisos confirmados en SQLite. La fecha es la de la **última línea** del archivo en la zona del cliente (por ejemplo, `-05:00`). El formato del log solo trae horas, por lo que el importador reconstruye los cruces de medianoche observables. El aviso se contabiliza en el momento en que apareció y no proporciona el momento de cada venta ni los ítems vendidos.
- `cargo check --workspace --locked` comprueba el crate nativo. En Windows, la compilación con el toolchain MSVC requiere las herramientas de C++ de Visual Studio y el SDK de Windows.
- `pnpm build` requiere Rust, el target `wasm32-unknown-unknown` y `wasm-pack` disponible en PATH. Usa el perfil release de Rust y omite la pasada opcional de Binaryen (`wasm-opt`) en este arranque. La exportación `coreVersion()` comprueba que JavaScript puede cargar el mismo crate que usa el cliente nativo.

## Configuración

La ingesta funciona sin credenciales ni variables de entorno. Para la futura integración web, reservar `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. `SUPABASE_SERVICE_ROLE_KEY` se usará exclusivamente en procesos de servidor autorizados. El workspace no requiere estos valores para arrancar.

El libro de mercado usa `.elioscope/ledger.sqlite` de forma predeterminada. `ELIOSCOPE_LEDGER_DB` permite elegir otro archivo. Los movimientos son locales y el resumen no publica datos en Supabase.

## Formato de movimientos confirmados

Ejemplo de un archivo de importación. Usar IDs propios estables y `occurred_at` como fecha UTC en milisegundos. Una venta puede indicar `fee` y `notice_id`; un aviso agregado se registra como `sale_notice` sin `item_id`. Para reconciliar una venta ya cargada, añadir un movimiento `reconcile_sale` con `id`, `sale_id` y `notice_id`.

```json
{
  "server": "pandora",
  "profile": "principal",
  "records": [
    {"kind":"purchase","id":"compra-1","occurred_at":1796428800000,"item_id":9257,"quantity":1,"kamas":1400},
    {"kind":"set_purchase","id":"asignacion-1","purchase_id":"compra-1","set_id":"nivel-20","slot":"amuleto","quantity":1}
  ]
}
```

## Datos y límites

- El diario de mazmorras, los marcadores de mapa y el log bruto quedan en el dispositivo.
- El overlay usa observación pasiva de logs y captura autorizada por el usuario. Se excluyen lectura de RAM, hooks, inyección y macros.
- Los logs se procesan como texto UTF-8 no confiable. El texto del juego se renderiza como texto y los eventos se validan antes de afectar datos locales.
- Crear una instancia de `LogParser` por flujo de `wakfu_chat.log` y llamar a `reset()` cuando se sustituya el archivo o se cambie de sesión. El parser acepta solo registros de combate con cabecera reconocida. En WASM `parseLine()` devuelve JSON para eventos reconocidos o `undefined`. Los daños con origen no demostrado quedan sin atribución. Los comandos solo se interpretan desde entrada local explícita.
- La telemetría agregada requiere consentimiento explícito y validación del servidor.
- El diagnóstico de combate de escritorio se acumula en memoria durante la sesión. El usuario puede copiarlo desde **Combate → Ubicación del registro → Copiar diagnóstico** y compartirlo manualmente. El informe excluye nombres, rutas y contenido de los registros.
- Supabase conserva el catálogo operativo. El cambio de `game_versions.is_active` no restaura las filas de un catálogo anterior.

## Lectura de combate en Windows

### Dónde escribe Wakfu

| Instalación | Carpeta | Evidencia |
| --- | --- | --- |
| Ankama Launcher | `%APPDATA%\zaap\gamesLogs\wakfu\logs` | Verificada en un PC con el cliente 1.94.3. `log4j.properties` usa rutas relativas (`logs/wakfu.log`, `logs/wakfu_chat.log`, rotación a 1 MB con `.1` y `.2`). `zaap-start.bat` fija `WAKFU_PREF_FILE_DIRECTORY=%ZAAP_LOGS_PATH%`, y el launcher lo resuelve a `%APPDATA%\zaap\gamesLogs\wakfu`. |
| Steam | `<biblioteca>\steamapps\common\Wakfu\preferences\logs` | **Verificada** con un cliente de Steam y el informe de la v0.1.5 (`activePathPattern: <instalación de Wakfu>\preferences\logs`). Sin el launcher de Ankama, el cliente guarda sus preferencias en `preferences`, dentro de la instalación, y los logs van a `logs` dentro de ellas. Es la misma regla que con Ankama: `<carpeta de preferencias>\logs`. |
| Steam (`Zaapi.exe`) | `%APPDATA%\zaapi\gamesLogs\wakfu\logs` | **No verificada.** Se deduce de la misma plantilla con el launcher de Steam. Ankama documenta `%APPDATA%\zaapi` para los registros del launcher, no para `wakfu_chat.log`. [Guía de Ankama](https://support.ankama.com/hc/es/articles/36995374380817-FAQ-Ankama-Launcher) |
| Steam, sin `ZAAP_LOGS_PATH` | `<biblioteca>\steamapps\common\Wakfu\logs` | **No verificada.** Candidata por si las rutas relativas se resuelven desde la carpeta de instalación. |
| Otros launchers | `%APPDATA%\*\gamesLogs\wakfu\logs` y `%LOCALAPPDATA%\*\gamesLogs\wakfu\logs` | Barrido de un nivel. Solo se añaden las carpetas que existen. |
| Cliente abierto | `<instalación>\logs` | La carpeta de instalación se obtiene de la ruta del ejecutable en marcha (`...\Wakfu\jre\bin\javaw.exe`). |
| Carpeta de trabajo | `<Steam>\logs`, `%USERPROFILE%\logs` | **No verificada.** log4j resuelve `logs/` desde la carpeta de trabajo del proceso, y Steam puede arrancar el cliente desde la suya. |
| Búsqueda amplia | Cualquier carpeta con `wakfu_chat.log` o `wakfu.log` | Se activa si no hay carpeta activa y Wakfu está abierto (cada 2 min) o tras 90 s sin cliente detectado (cada 5 min). Recorre la instalación abierta, las carpetas de Wakfu en Steam, la raíz de Steam (2 niveles), `%USERPROFILE%` (4 niveles, sin AppData), AppData y LocalAppData (6 niveles). Salta recursos del juego, Java, cachés, `Temp`, `Packages` y carpetas de navegadores. Tiene un límite de 400.000 entradas, no sigue enlaces y solo lee nombres. En un PC de pruebas tardó entre 1,9 y 10,7 s en un hilo aparte. |

Las bibliotecas de Steam se leen de `HKCU\Software\Valve\Steam\SteamPath`, de `HKLM\...\Valve\Steam\InstallPath` y de `steamapps\libraryfolders.vdf`. El proceso del juego se identifica solo por la ruta de su ejecutable (`QueryFullProcessImageNameW`). Elioscope no lee la memoria del proceso, su entorno ni su línea de comandos, así que no puede conocer `ZAAP_LOGS_PATH`. Por eso la decisión final depende de la escritura observada.

### Selección de la fuente activa

`combat/source.rs` sigue a la vez todas las carpetas candidatas y la carpeta manual.

- Al arrancar, los archivos existentes se leen desde el final. No se importa historial.
- Las carpetas conocidas que aún no existen se siguen desde su primera línea cuando aparecen. Eso cubre abrir Elioscope antes que Wakfu. Una carpeta encontrada por el barrido después del arranque también se lee desde el principio si sus registros son posteriores al arranque.
- Una carpeta pasa a ser la activa cuando recibe líneas completas. La existencia de un archivo, su fecha o una selección manual solo deciden qué se muestra antes de la primera escritura. Mientras tanto, se prefiere la instalación del cliente abierto.
- La carpeta activa conserva la prioridad mientras haya escrito en los últimos 10 s. Las líneas de otra carpeta se guardan hasta 30 s (máximo 512). Si la carpeta activa queda en silencio y la otra sigue escribiendo, el cambio procesa esas líneas guardadas, así que el golpe que reveló la nueva fuente cuenta.
- La selección manual se aplica al instante y queda como recuperación. Si otra carpeta escribe mientras la elegida está en silencio, se usa la que escribe y aparece un aviso.
- La rotación de log4j se detecta por tamaño menor o por cabecera distinta, y el archivo nuevo se lee desde su primera línea.
- La deduplicación entre `wakfu.log` y `wakfu_chat.log` se mantiene dentro de una misma instalación. La cola de mensajes reflejados se vacía al cambiar de fuente.

### Estado de lectura y diagnóstico

`reader.status` vale `searching`, `waiting` (hay archivo pero no líneas nuevas), `error` (permiso denegado o error de E/S), `no_combat` (entran líneas, pero ninguna actualización de combate), `receiving` o `paused`. La interfaz principal y el HUD muestran el mismo mensaje. El HUD no se oculta por falta de combate hasta llegar a `receiving`.

**Carpeta aprendida.** Cuando una carpeta pasa a ser la activa por escritura, y no es la elegida a mano, se guarda como `learnedLogDirectory` en `combat_settings.json`. En los siguientes arranques se vigila desde el primer segundo, sin búsqueda amplia, y la escritura sigue decidiendo si se usa.

**Patrón de ruta.** El diagnóstico incluye `activePathPattern` y `session.deepSearchPatterns`, la forma de la ruta sin datos personales. Por ejemplo `%APPDATA%\zaap\gamesLogs\wakfu\logs`, `<Steam>\logs`, `<instalación de Wakfu>\game\logs` u `<otra carpeta>\…\Wakfu\logs`. Cuando un patrón nuevo aparece en un informe, se añade a la lista fija de `wakfu_log_candidates`, así funciona al instante para todos.

**Copiar diagnóstico** añade `learnedLogLocation`, `session.deepSearches` y `session.deepSearchFolders` (búsquedas amplias y carpetas encontradas), `readerStatus`, `readerWarnings` y `sources`. `sources` incluye `runningClients`, `activeKind`, `shownKind`, `manualStale`, `otherSourceWriting`, `switches`, `droppedLines` y, por carpeta, el tipo, el estado de cada archivo (`missing`, `present`, `permission_denied`, `read_error`), los conteos de líneas y los segundos desde la última escritura. No incluye rutas, nombres ni texto del chat.

| Campo de `session` | Cómo leerlo |
| --- | --- |
| `chatLines`, `technicalLines` | Líneas aceptadas desde la carpeta activa. |
| `selectedLines` | Líneas que llegaron al analizador tras el filtro y el emparejamiento entre archivos. |
| `combatUpdateBatches` | Lotes con alguna actualización de combate. |
| `sourceSwitches` | Cambios de carpeta activa por evidencia de escritura. |
| `hudVisibility`, `hiddenOutsideCombat`, `hiddenForForeground` | Estado y transiciones de ocultación del HUD. |

### Qué está verificado

- **Con archivos ficticios (pruebas en `cargo test`):** Steam y Ankama juntos, con el registro antiguo más reciente en Ankama. Elioscope abierto antes que Wakfu. Carpeta que aparece tarde. Rotación. Carpeta manual inactiva. Dos fuentes que escriben a la vez sin perder el primer golpe. Golpe solo en `wakfu.log` con el chat inactivo. Reflejo en el chat sin duplicar. Estado de lectura e informe sin rutas.
- **Con el ejecutable de escritorio y un `APPDATA` simulado:** una carpeta manual de Ankama inactiva y Zaapi como carpeta que escribe. Al arrancar no se importó historial y el HUD mostró la nota de espera. Un golpe de 120 llegó primero por `wakfu.log` y después por `wakfu_chat.log`. El HUD mostró «Daño observado 120» una sola vez con el estado `receiving · Steam`. Tras reiniciar no se reimportó.
- **Diagnóstico real de Steam con la v0.1.4:** se detectó el cliente de Steam (`runningClients: steam_game`). De 8 carpetas candidatas, solo tenía archivos la de Ankama elegida a mano, y no recibió líneas. Ni `zaapi\gamesLogs\wakfu\logs` ni `<instalación de Steam>\logs` contenían registros. Por eso se añadieron la carpeta de trabajo y la búsqueda amplia. La opción «Abrir la carpeta de logs» que citaba una guía de Ankama no existe en el cliente usado.
- **Verificado con el juego real (Steam, v0.1.5):** se detectó el proceso de Steam y Wakfu escribe en `<instalación>\preferences\logs`. La búsqueda acotada dentro de la instalación encontró la carpeta sin búsqueda amplia (`deepSearches: 0`). Se leyeron 1.791 líneas técnicas y 527 de chat, y la carpeta antigua de Ankama quedó ignorada. Desde la v0.1.6 esa ruta es fija para todas las instalaciones de Steam.

## HUD en el juego

- **Geometría.** El contenido se alinea a la derecha y se escala desde su esquina superior derecha. Antes, con escala menor del 100 % (el modo «HUD compacto · 1 pantalla» usa 78 %), el contenido quedaba fuera de la ventana por la derecha. Al crecer, la ventana conserva su borde derecho y se mantiene dentro del área de trabajo del monitor (`place_resized`, `clamp_into`). Una posición guardada de otro monitor también se recoloca dentro.
- **Tamaño libre.** Se cambia arrastrando la esquina inferior derecha (`/hud/resize`) y se guarda como `hudWidth` y `hudHeight` en píxeles lógicos. Mientras hay tamaño guardado, la ventana no sigue el tamaño del contenido: la tira de hechizos se reparte en dos filas con tantos como quepan (hasta 16) y el medidor muestra hasta 12 luchadores. Con doble clic en la esquina (`/hud/resize-reset`) o con `combat_reset_hud_size` vuelve al tamaño automático. Fuera de la esquina y de la barra superior, el HUD sigue dejando pasar los clics a Wakfu.
- **Letra e iconos.** `hudFontScale` (0,8–1,8) y `hudIconScale` (0,8–2,0) se aplican como variables CSS, independientes de `hudScale`.
- **Ajustes conservados.** `combat_update_settings` conserva la posición y el tamaño guardados, así que una copia antigua del panel principal no los deshace.
- **Hechizos por combate.** Al detectar un combate nuevo (`current_fight_id`), se vacían los hechizos recientes del HUD y del búfer de OBS.
- **Detección del hechizo bajo el cursor.** El HUD envía un rectángulo por cada hechizo, así que la detección funciona también con varias filas.

## Imágenes del juego instalado

- **Monstruos.** `contents/animations/npcs/npcs.jar` contiene una animación por aspecto de monstruo, con nombre `<familia><id del monstruo con 5 dígitos>.anm`. El id es el `breed` de las líneas `[_FL_]`, así que la lista de nombres del jar relaciona cada monstruo con el número de imagen de Ankama: `static.ankama.com/wakfu/portal/game/monster/42/<número>.png`. Verificado: Wabbit `2566` → `155202566`. En la instalación de pruebas hay 1.618 monstruos. Algunos no tienen imagen en el CDN (Zanahowia `155205531` devuelve 403); en ese caso la interfaz oculta la imagen.
- **Retratos de clase.** `contents/gui_jar/gui.jar` → `breeds/illustrations/circle/<clase × 10 + sexo>.tga` (48 × 48, TGA de 32 bits sin comprimir). Se convierten a PNG, se guardan en `icon-cache/portraits-v2/` y se sirven en `/icons/portrait/<clase × 10 + sexo>.png`. El log no incluye el sexo: el jugador lo elige (`femaleCharacters` en los ajustes, comando `combat_set_character_sex`) y por defecto se usa el masculino. Se probó reconocerlo comparando la barra de turnos con `breeds/characterTurnIllustrations/`, pero con casillas de 36 px y la letra y la espada encima no era fiable (diferencia media de 31–38 sobre 255, confundía Ocra hombre y mujer).
- **Iconos de estados.** `gui.jar` → `icons/states/<id del estado>.tga`; los nombres salen de `contents/i18n/i18n_<idioma>.jar` (`content.8.<id>=Nombre`, Latin-1 con escapes `\uXXXX`). Solo 946 de 4.779 estados tienen un archivo con su propio id; el resto se enlaza en `bdata`, que no se lee. Por eso el icono se busca en este orden: icono propio del estado, hechizo con el mismo nombre, pasiva o hechizo indicado en la línea (`Afiladura (+40 niv.) (Esquivo)`) y, por último, el hechizo que el registro asoció a ese estado en combates anteriores (el último lanzado por quien tiene el turno). Lo aprendido se guarda en `icon-cache/state-spells.json`. En los combates de prueba, 8 de 30 estados tenían icono propio.
- **Cómo se leen.** Un lector zip propio lee solo el directorio y la entrada necesaria (`game_assets.rs`, con `miniz_oxide` y `png`, que ya estaban en el `Cargo.lock`). No se modifica ningún archivo del juego. La instalación se toma del proceso de Wakfu abierto, de `%LOCALAPPDATA%\Ankama\Wakfu` o de las bibliotecas de Steam.
- **Daño directo e indirecto.** *Directo* es el daño de los golpes que pertenecen a un hechizo lanzado en ese turno (sin etiqueta, o con la etiqueta del hechizo). *Indirecto* es lo demás: golpes con la etiqueta de un efecto que no es un hechizo de ese turno, como pasivas, balizas, sangrados, venenos o glifos, y también los golpes fuera de turno (`TurnRecord::direct` / `indirect`). Cada luchador tiene `damageDirect`/`damageIndirect`, `lastTurnDirect`/`lastTurnIndirect` y `prevTurnDamage`/`prevTurnDirect`/`prevTurnIndirect`. El HUD los muestra en la línea «Dir · Ind · Ant.» bajo el contador.
- **Dueño del daño indirecto.** El orden es:
  1. El dueño del efecto. Se aprende de los hechizos y golpes, y de los estados con nivel sobre un enemigo (`Objetivo: Estado (Niv. N)` o `(+N niv.)`). Un estado que aparece justo después de cerrarse el turno de un aliado es de ese aliado; así se resuelve la Hemofilia del Sram, que aparece al cerrar el turno.
  2. Si no se conoce, el último aliado que golpeó a ese enemigo.
  3. Si no, el único aliado del combate.

  El efecto de un aliado que golpea durante el turno de otro aliado se atribuye a su dueño, salvo que quien juega haya lanzado un hechizo con ese nombre. El daño fuera de turno se suma a `others` del último turno de su dueño. Así, el sangrado que golpea al inicio del turno enemigo cuenta en el turno que lo provocó y aparece en **Ant.** cuando empieza el turno siguiente. Prueba con líneas reales: `hemofilia_after_the_turn_goes_to_the_sram_previous_turn`. Al reproducir los logs reales de la PC de pruebas (`unattributed_damage_on_this_pc`), 1.386.920 de daño a enemigos quedaron atribuidos y 0 sin atribuir. Antes del arreglo, las dos Hemofilias del combate de prueba se perdían.

## Combate retomado y tarjeta del enemigo

- **Abrir a mitad de combate.** Al empezar a seguir `wakfu.log`, `LogTail::seek_to_open_fight` busca en sus últimos 8 MB la última línea `[_FL_] fightId=N`. Si no hay `End fight with id N` después y el archivo cambió en los últimos 10 minutos, la lectura empieza en la primera línea `[_FL_]` de ese combate. `wakfu_chat.log` sigue desde el final; el emparejamiento de líneas evita contar dos veces. Prueba: `finds_the_start_of_a_fight_still_in_progress`.
- **Tarjeta del enemigo.** `card-ocr.ps1` usa la captura de `market-ocr.ps1` (PrintWindow) y el OCR de Windows. La palabra «Niv. N» es el ancla y su ancho da la escala; cada valor se amplía y se umbraliza por el canal más brillante (con un segundo intento a otro umbral si sale vacío). Las resistencias en % se calculan con `1 - 0,8^(fijo/100)` desde el valor fijo entre paréntesis. Si el OCR lee la «/» como «1» («6/6» → «616»), se recupera el par. La lectura se lanza sola al soltar el clic derecho en combate con Wakfu delante (`GetAsyncKeyState`, 350 ms después), o con el botón ▣. Una lectura automática sin tarjeta no muestra nada. Las tarjetas se guardan por luchador durante el combate (`enemyCard.cards`). Cada tarjeta guarda `damageAtRead` (daño de los aliados a ese nombre al leerla) y `resistChangesAtRead`. El HUD resta el daño posterior (`foeTotals`) a los PdV y suma a las resistencias fijas los cambios posteriores de `resistChanges` (líneas `Objetivo: ±N resistencia elemental|fuego|agua|tierra|aire`, solo sobre enemigos; «de resistencia por la espalda» no cuenta), y recalcula el %. Con varios enemigos del mismo nombre el daño se mezcla.
- **Ventana delante.** El HUD solo se muestra si el proceso en primer plano es Wakfu (ruta del ejecutable); el título solo se usa si no se puede leer la ruta, y debe ser `Nombre - WAKFU`. Antes, un canal de Discord llamado «Wakfu…» mostraba el HUD.
- **Daño observado.** Solo se usa si no se conoce a ningún aliado (`allyCount = 0`).

## Sprints

- [x] Sets, persistencia local. Constructor guarda por separado el equipo actual por ranura, las fijaciones y la propuesta aceptada. El comparador muestra los PA, PM, crítico y resistencia mínima de las piezas registradas. El equipo actual cuenta como disponibilidad del set sin modificar el inventario compartido.
- [x] Sets, acceso al catálogo real. El Constructor busca en el índice local por nombre, ID y ranura, incluso por encima del nivel configurado. Equipar registra un objeto para comparar sus estadísticas base. La revisión del objeto habilita su uso por el optimizador.
- [ ] Sets, flujo de equipamiento en una sola pantalla. Buscar por ranura, inspeccionar el cambio de estadísticas y equipar con aviso de bloqueos. La [hoja de ruta de Sets](<reports/Hoja de ruta de Sets.md>) define la prueba inicial con un arma de nivel 170 y el orden para Aptitudes, Resumen, Hechizos y Encantamientos.
- [ ] Diseño visual. Estudiar el estilo artístico de Wakfu el 8 de diciembre y definir cómo llevarlo a Elioscope. Usar el Constructor de Sets como primera pantalla de referencia.
- [x] Diario de salidas. Los avisos de uso y de pérdida de objetos se conservan por separado dentro del combate y durante la ventana de botín posterior. El saldo estimado requiere cantidades descontadas y precios para las pérdidas y el botín. La salida guarda los compañeros observados, la media ponderada de segundos devueltos por personaje y la ciudadanía por Devoción. Los avisos de Devoción fuera de combate se guardan localmente junto al Diario.
- [x] Sprint 1, arranque. Workspace pnpm/Turbo/Cargo, migración inicial e ingesta versionada.
- [x] Sprint 1, catálogo. Carga transaccional y repetible verificada en PostgreSQL local con el parche 1.94.3.65.
- [x] Sprint 1, Supabase. Migración remota `20261205045042_initial_schema` y carga inicial del parche `1.94.3.65` (10.628 ítems, 295 estados y 5.460 recetas). En remoto el MCP requirió lotes; el parche se activó después de comprobar todas las referencias y conteos.
- [x] Sprint 1, LogParser base. Núcleo nativo y WASM con pruebas ES/EN/FR/PT y comprobación de solo lectura en un log real en español.
- [ ] Ampliar fixtures con logs reales EN/FR/PT y validar atribución indirecta extremo a extremo con combates que incluyan estados, glifos y trampas.
- [x] Informe de combate. Los cierres explícitos separan el daño por combate y turno. Los golpes sin marca de turno se muestran con turno sin detectar y conservan sus totales. Verificado con una regresión WASM y el registro activo.
- [x] Lanzamientos explícitos. Adaptación del parser MIT de TakTik, versión fijada en el aviso de terceros. El informe agrupa hechizos por lanzador y cuenta críticos declarados. La lectura WASM reconoció 4.466 lanzamientos en el registro activo y dos rotaciones. En las líneas añadidas desde Moon reconoció 399 lanzamientos y 125 críticos. EN y FR usan formatos documentados por TakTik y comprobados en fixtures locales. PT sigue pendiente para este evento.
- [x] Análisis de la brecha en escritorio. El informe reconoce curación positiva, armadura y XP por receptor, además de avisos de tiempo devuelto y turnos pasados en español. «Leer combate del registro activo» analiza las líneas completas del canal de combate y deja fuera los canales de chat personal. La prueba de la brecha identificó 114 curaciones positivas, 67 registros de armadura, 31 avisos de tiempo devuelto y 3 turnos pasados en el tramo nuevo. Los avisos no se convierten en rondas numeradas.
- [x] Escritorio en un monitor. El seguimiento en vivo comienza al final de los archivos existentes y reserva los informes previos para importación manual o peleas guardadas. Lee los mensajes de combate de `wakfu_chat.log` y `wakfu.log`, toma el plantel del registro técnico y empareja los mensajes reflejados por hora y contenido. El HUD compacto muestra daño observado si no se ha podido atribuir a un aliado.
- [x] Detección de registros en Windows. Se siguen a la vez las carpetas de `zaap`, `zaapi`, `zaap2`, otros launchers en AppData, las bibliotecas de Steam y la instalación del cliente abierto. La carpeta activa se elige por escritura observada (ver «Lectura de combate en Windows»). La ubicación elegida se guarda en la configuración local, sirve como recuperación y también se usa para la lectura manual y los avisos de mercado. Solo se leen `wakfu.log` y `wakfu_chat.log`.
- [x] Sprint 2, FormulasEngine de combate. Resistencia directa e inversa, daño, EHP y parada, voluntad y placaje, verificados en Rust y WASM. El daño se devuelve antes del redondeo de presentación. La inversión de daño solo estima resistencia si las demás mitigaciones se conocen.
- [x] Sprint 2, ConstraintRealityEngine. Verificación previa de metas de PA, PM, crítico y resistencias en Rust y WASM (`assessBuildGoals`). Recibe variantes de equipo, aportes base y techos de aptitudes. Solo degrada una meta estricta si supera un techo optimista por nivel, ranuras y presupuestos. El solver conjunto decidirá si existe una combinación legal. Los precios desconocidos cuentan como cero únicamente al estimar el techo para evitar falsos descartes.
- [x] Sprint 2, BuildSolver base. Búsqueda acotada por nodos en Rust y WASM (`solveBuild`), usando variantes normalizadas y una asignación concreta de aptitudes. Aplica ranuras obligatorias, Pin/Ban, presupuestos, bloqueos de ranura, familias únicas y límites de reliquia/épico. Verifica las condiciones contra las estadísticas finales recalculadas y distingue optimización completa, inviabilidad y búsqueda limitada. Prioriza la suma de déficits y desempata por coste y cantidad de piezas.
- [x] Sprint 2, adaptador de catálogo. Decodifica estadísticas fijas relevantes para el solver y normaliza ranuras y bloqueos. La vista previa del parche 1.94.3.65 contiene 8.028 piezas. La integración WASM se verificó con el Amuleto de Jalató Real y una revisión y precio de prueba.
- [x] Sprint 2, InventoryFirstSolver base. `solveInventoryBuild` consume un inventario local de copias sin encantamientos, registra el origen de cada pieza y comparte las cantidades por ID entre ranuras. Las compras sin precio quedan pendientes de cotizar y el presupuesto solo se confirma cuando se conocen todos los costes. Probado con cuatro piezas del Jalató Real del CDN y un inventario y revisión de simulación.
- [ ] Sprint 2, catálogo del solver. Conseguir condiciones de equipo verificadas, cubrir efectos dinámicos y conectar precios por servidor. El snapshot de 1.94.3.65 no expone las condiciones de equipamiento y el resumen de mercado aún no tiene medianas.
- [ ] Sprint 2, inventario. Conectar persistencia local y planificar crafteo, engarces y copias con encantamientos específicos.
- [x] Libro de mercado. Importación y consultas locales en SQLite, gasto acumulado por set, rankings por unidades o kamas, y conciliación de ventas agregadas con sus detalles.
- [x] Libro de mercado, avisos de venta. Vista previa e importación de avisos agregados del log español con IDs estables. Verificado en un log real y en SQLite aislado.
- [ ] Libro de mercado, captura. Conseguir muestras verificables de compras y ventas detalladas y conectar la revisión de OCR bajo demanda.
- [x] Sprint 2, constructor web base (funcional). Interfaz estática en `apps/web` conectada al motor WASM (`solveInventoryBuild`, `resistancePercent`, `summarizeMarketLedger`, `parseMarketSaleNotices`, `LogParser`, `Attack`, `effectiveHp`, `flatResistanceForPercent`) con metas de PA/PM/crítico/resistencia, aptitudes fijas, Pin/Ban, copias en inventario, persistencia local en IndexedDB, explorador del catálogo real `1.94.3.65` (6.708 piezas revisables con precios locales y exportación), importación local de avisos de venta desde `wakfu_chat.log`, libro JSON compatible con `pnpm ledger import`, analizador local de combate (ES/EN/FR/PT) con calculadora de daño/resistencia inversa/EHP y diario local de mazmorras. Verificada con 17 pruebas Node/WASM, 30 pruebas Rust, compilación estática y E2E en Chromium.
- [x] Sprint 2, rediseño del constructor. Armería de 15 ranuras con filtros, iconos de ítems, paletas de Astrub, Brâkmar y Moon guardadas en el navegador, y cargador de jalató original compatible con movimiento reducido. La búsqueda WASM corre en un Web Worker.
- [ ] Sprint 2. IA en cascada y condiciones verificadas masivas / medianas de mercado por servidor.
- [x] Sprint 3, primer cliente Windows Tauri v2. `pnpm --filter @elioscope/desktop start` compila la web y abre su versión de escritorio. En el mercado, «Revisar registro activo» lee a petición `%APPDATA%/zaap/gamesLogs/wakfu/logs/wakfu_chat.log` (hasta 25 MB). El núcleo Rust devuelve únicamente avisos reconocidos. Tras revisar fecha, zona, cantidades e importes, el usuario puede incorporarlos al libro local de la ventana (IndexedDB). El intercambio con SQLite sigue disponible mediante JSON.
- [x] Mercado, revisión de operaciones en Windows. «Leer ventana de Wakfu» solicita una sola imagen del área cliente con PrintWindow y reconoce texto en memoria con Windows.Media.Ocr. El usuario selecciona la línea, revisa objeto del catálogo activo, unidades, total y fecha, y confirma. Una compra suma el lote al inventario y permite imputar una unidad al set. Una venta puede conciliarse con un aviso agregado y aparece en el ranking por unidades. La transcripción manual también funciona en la web.
- [ ] Validar captura y lectura con el renderizador y el historial de un cliente Wakfu real. El ensayo de extremo a extremo utiliza una ventana sintética.
- [x] Corrección de importes sugeridos por OCR. La revisión acepta separadores de miles con punto o espacio y deja el importe vacío si la lectura es ambigua.
- [x] Integridad del libro local. Las escrituras de la interfaz leen y actualizan la última versión dentro de una transacción IndexedDB. El primer libro importado puede fijar servidor y perfil en un espacio vacío. Los libros preexistentes sin esos datos conservan el ámbito local/principal. La venta ofrece un descuento explícito de existencias, con validación dentro de la misma transacción.
- [x] Conjuntos separados. El constructor guarda el nombre, nivel, metas, presupuesto, aptitudes y restricciones de cada conjunto. El selector está disponible en Constructor y Libro y Logs. Las compras asignadas se imputan al conjunto elegido y el inventario se comparte dentro del espacio local. Los gastos anteriores conservan el identificador del conjunto original. Verificado en Edge con dos conjuntos, dos compras y reapertura.
- [x] Corrección de importes en el historial confirmado. Las compras y ventas detalladas permiten corregir el total del lote. El motor valida comisión y conciliación antes de escribir y recalcula el gasto asignado y los ingresos. La corrección conserva el identificador para mantener sus referencias. Un JSON anterior con otro importe para el mismo ID se considera un conflicto.
- [x] Corrección de cantidades y revisión de duplicados. Las operaciones nuevas guardan localmente si afectaron a existencias. Al corregir una cantidad se aplica solo la diferencia en la misma transacción y se validan las asignaciones, el saldo y la conciliación. Para movimientos anteriores o importados, el ajuste de existencias es explícito. El formulario de mercado pide una confirmación separada cuando coincide tipo, objeto, minuto, cantidad e importe. El historial filtra por tipo, nombre o ID.
- [x] Oficios y rutas de fabricación (UI web). Pestaña «Oficios» respaldada por `professions-index.json` (8.216 materiales/productos y 5.460 recetas de 1.94.3.65, cruzando `items.json` y `jobsItems.json`). Guarda niveles de los 14 oficios y stock compartido de recursos en IndexedDB (buscador sin acentos y pegado de lista/JSON). Ofrece tres vistas conectadas: «Aprovechar mi stock» (recetas listas al 100%, casi completas e inspección inversa «¿Dónde se usa?»), «Ruta más cómoda» por tramos de nivel (stock, simplicidad, profundidad de sub-crafts y `xpRatio`) y «Plan paso a paso» en vivo sobre WASM `planCraft` con exclusión de intermedios para compra.
- [x] Mercado, OCR por coordenadas y catálogo comerciable completo. `market-ocr.ps1` y `ocr.rs` devuelven `OcrCapture` con bounding boxes por palabra; `market-ocr-logic.ts` detecta encabezados de «Historial» (`Fecha`, `Nombre`, `Nivel`, `Encantamiento`, `Cantidad`, `Precio`), agrupa filas por eje Y y columnas por eje X, lee precios sin exigir símbolo de kamas, conserva multiplicidad entre ventas idénticas del mismo día y deja fechas ilegibles pendientes de revisión humana. `MarketReview` y el historial resuelven ahora el catálogo completo de artículos comerciables (`market-items.json`, ~10.628 ítems entre equipo, recursos y consumibles).
- [x] Eliminación segura en historial de mercado y aplicación de crafteo al stock. El historial confirmado permite deshacer compras, ventas detalladas y avisos agregados con confirmación en dos pasos, revirtiendo existencias rastreadas, retirando asignaciones huérfanas y bloqueando borrar avisos con ventas conciliadas (validado por WASM antes de confirmar en IndexedDB). En «Oficios → Plan paso a paso», se añadieron «Copiar faltantes» y «Aplicar crafteo a mi stock» cuando la tanda está cubierta al 100%.
- [x] Oficios, procedencia de recolección y planos 1.94. `stage-engine.mjs` cruza `collectibleResources.json`, `harvestLoots.json` y `blueprints.json` de 1.94.3.65 (347 recursos recolectables y 221 recetas con plano), marcando origen de recolección en faltantes/buscador, priorizando materiales auto-recolectables en «Ruta más cómoda» y ocultando recetas con plano por defecto.
- [x] Sprint 3, seguimiento de sesiones en vivo y modo overlay pasivo en escritorio. `read_combat_log_delta` lee solo bytes nuevos de `wakfu_chat.log` con detección de rotación, `CombatAnalyzer` ofrece seguimiento en vivo cada 3 s y guardado en 1 clic hacia el Diario local, y la barra superior en escritorio permite fijar la ventana siempre encima (`set_always_on_top`).
- [x] Combate v1.0 y tema Krosmoz (Wakfu). Nueva paleta predeterminada **Krosmoz (Wakfu)** (obsidiana, cian Wakfu `#38e4d8`, bronce dorado `#e6c173` y colores elementales oficiales Fuego/Agua/Tierra/Aire/Luz/Stasis). `log_parser.rs` (WASM recompilado) incorpora `timestamp_ms`, `Anticipación/Block`, `Robo de vida`, `Invocaciones` y `Botín/Kamas` de fin de combate en ES/EN/FR. `analyzeCombatSession` agrupa por combate y turno con atribución de invocaciones, desglose por hechizo, línea de turnos y modo **Mini HUD** compacto para overlay.
- [ ] Sprint 3. SQLite integrado directo en escritorio (además de JSON/CLI) y ventanas independientes.
- [ ] Sprint 4. Telemetría opt-in, auditoría de privacidad y publicación comunitaria.

Actualizar este archivo conforme se cierre cada módulo.

## Proyectos comunitarios revisados

- El código reutilizable se fija a una revisión, se adapta dentro del repositorio y conserva la atribución y licencia correspondientes. Los proyectos con permisos sin verificar sirven para identificar comportamientos y casos de prueba. Las implementaciones propias se basan en especificaciones, salidas observables y datos autorizados.
- [Wakfu Professions Overlay](https://github.com/TheProdigy27/Wakfu-Professions-Overlay/tree/49745bc7b59325c07089ae27004971b4b75d7ff2) aporta el recorrido con existencias y sobrantes compartidos y la precedencia de ingredientes. Primera adaptación Rust/WASM disponible por CLI. La receta predeterminada es la de menor nivel e ID entre las variantes que no son mejoras. Las variantes de mejora requieren selección expresa. Hay que completar la interfaz de fabricación y validar los requisitos de oficio y de planos.
- [TakTik](https://github.com/Utruna/TakTik) aporta formatos de lanzamiento y referencias para seguir rotaciones, detectar fin de combate y correlacionar el log técnico. Los tres archivos `wakfu.log` examinados contenían marcadores `[FIGHT]` y `[_FL_]`. En esa muestra no hubo marcadores `[Trade]`. Un intercambio entre jugadores y una venta del mercadillo requieren evidencia propia.
- [Wakfu Builder Assistant](https://github.com/gabriel20x/wakfu-builder-assistant) publica un modelo MILP con HiGHS/WASM y pruebas de paridad. Es candidato para comparar soluciones y reglas sobre el mismo parche antes de cambiar el solver.
- [Wakfu Companion](https://github.com/Nexus-Hub/Wakfu-Companion) documenta el seguimiento del log, la XP y el resumen de sesiones. Queda como referencia funcional mientras no se verifique una licencia de código.
- [Wakassets](https://github.com/Vertylo/wakassets) se usa para iconos enlazados en la armería. Su repositorio documenta que los recursos son de Ankama.
