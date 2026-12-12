# AGENTS.md — reglas para cualquier IA que toque Elioscope

Claude, Codex, Gemini y otras IA leen este archivo antes de trabajar. Si un cambio choca con algo de aquí, **para y pregunta al dueño**. No lo rodees.

`CORE.md` describe la estructura y los comandos de datos. **Trabajo pendiente acordado:** `docs/plan-personajes.md` (el personaje en el centro de la app) y `docs/plan-arranque-y-actualizaciones.md` (abrirse con Wakfu y actualizarse sola); lo siguiente inmediato está en `docs/pendiente.md`. Léelos antes de seguir. `README.md` es la cara pública. Este archivo explica qué no se puede romper y por qué.

## 1. Reglas que no se negocian

1. **No tocar el juego.** Elioscope solo lee archivos de registro de Wakfu y la pantalla, igual que una captura. Están prohibidos:
   - leer o escribir la memoria del juego, los hooks y la inyección;
   - enviar teclas o clics a Wakfu y las macros.

   Esto aplica también al modo lector, al OCR y al HUD.
2. **No publicar recursos de Ankama.** Prohibido empaquetar archivos sacados de la instalación de Wakfu:
   - `gui.jar` solo se estudia;
   - la fuente `wci.ttf` no se usa nunca;
   - los iconos se cargan del CDN público de Ankama o de la caché local del jugador.

   Las fuentes tipográficas y las licencias de terceros están en `THIRD_PARTY_NOTICES.md`.
3. **Local primero.** Los datos del jugador (builds, libro, diario, registros) se quedan en su equipo. Solo se comparte algo con consentimiento explícito (la Comunidad).
4. **Pruebas con datos ficticios y aislados.** Ninguna prueba envía mensajes reales, borra archivos del usuario ni toca su Wakfu.
5. **Commit, push y versiones solo cuando el dueño lo pide.** Nunca uses `--no-verify` ni te saltes hooks.
6. **Respuestas al dueño en español.**

## 2. Antes de dar algo por terminado

Ejecuta todo esto y confirma que pasa. Si algo falla, dilo con la salida real.

| Qué | Comando (desde la raíz) |
| --- | --- |
| Pruebas web y scripts | `node --test scripts/*.test.ts apps/web/app/*.test.ts` |
| Tipos web | `cd apps/web && npx tsc --noEmit -p .` |
| Build web | `cd apps/web && npx next build` (exporta a `apps/web/out/`) |
| Navegador | `node scripts/browser-regression.mjs` (necesita `ELIOSCOPE_CHROMIUM` y `ELIOSCOPE_PLAYWRIGHT_MODULE`) |
| Rust | `cd apps/desktop/src-tauri && cargo test --locked --offline` |
| App de escritorio | `cd apps/desktop/src-tauri && cargo build --locked --offline`, que genera `target/debug/elioscope-desktop.exe` en la **raíz** del repo |

- Si arreglas un fallo, añade una prueba que lo reproduzca. Las pruebas son la red que avisa cuando una IA rompe algo; un comentario no avisa.
- No bajes el listón para que todo pase en verde. Están prohibidos:
  - borrar o saltar pruebas;
  - quitar asserts;
  - añadir `@ts-ignore` o `eslint-disable`;
  - meter `unwrap()` donde antes había manejo de errores.

## 3. Mapa: qué hace cada parte

### Escritorio (Rust, `apps/desktop/src-tauri/src`)
| Archivo | Para qué sirve |
| --- | --- |
| `main.rs` | Arranque de Tauri y lista de comandos que la web puede llamar. Si añades un comando, regístralo en **las dos** listas (Windows y no Windows). |
| `shell.rs` | Orbe flotante, posición del panel y vigilante que reabre el HUD cada 3 s si debería estar abierto. |
| `combat/log_reader.rs` | Lee `wakfu.log` y `wakfu_chat.log` línea a línea (`LogTail`). Gestiona la rotación de archivos y la vuelta atrás a un combate abierto. |
| `combat/source.rs` | Elige qué instalación de Wakfu (Ankama, Steam…) está escribiendo de verdad. |
| `combat/turn_tracker.rs` | Convierte líneas del registro en daño, turnos y lanzamientos. |
| `combat/mod.rs` | Estado del combate, bucle de sondeo y comandos `combat_*`. |
| `combat/challenge.rs` | Reto del combate: el registro solo dice al final si se superó, así que al empezar cada combate se lee la ventana unas veces (~20 s, solo captura) y se reconoce el reto por su objetivo con los textos del juego (`content.140` nombre, `141` objetivo, `142` reglas). Las líneas del chat (el resultado del combate anterior) nunca cuentan. El HUD lo muestra en grande 3 s y luego en una línea. Ajuste `challenge_banner`. |
| `combat/ingame_window.rs` | Ventana del HUD sobre Wakfu: la oculta fuera de combate o fuera de Wakfu y la excluye de capturas si el jugador lo elige. |
| `combat/settings.rs` | Ajustes guardados del combate, con migraciones de versiones viejas. |
| `ocr.rs`, `market-ocr.ps1` | Lectura bajo demanda de la ventana de Wakfu (mercado e inventario) con el OCR de Windows. |
| `market_scan.rs`, `market-scan.ps1` | Escaneo del mercado: un PowerShell captura la ventana (PrintWindow), vigila solo la tabla del Mercadillo y la lee cuando cambia y se queda quieta (`market:page`). Se cierra solo si Elioscope se cierra. Nunca pulsa nada. |
| `reader.rs`, `reader-ocr.ps1` | **Modo lector**: con el ratón quieto sobre Wakfu, lee el recuadro de hechizo o de pieza que muestra el juego. Apagado por defecto. |
| `updater.rs` | Actualizaciones desde GitHub Releases. |
| `launch.rs` | Arranque: iniciar con Windows (entrada `Run` de HKCU, solo si el jugador lo activa), mostrarse y ocultarse con Wakfu (solo mira la lista de procesos), comprobar actualizaciones cada 4 h e instalarlas solas fuera de combate si el jugador lo permite. |

### Web (Next.js, `apps/web/app`)
La lógica pura vive en `*-logic.ts` (con pruebas en `*.test.ts`); los componentes, en `*.tsx`. **Pon la lógica nueva en un `.ts` con prueba, no dentro de un componente.**

| Archivo | Para qué sirve |
| --- | --- |
| `builder.tsx` | Pantalla principal: pestañas, build activa y conexión con la app de escritorio. |
| `builder-data.ts`, `builder-logic.ts` | Tipos del espacio de trabajo (`Workspace`, `BuildPlan`) y su normalización. Un campo nuevo de build va en **los dos tipos y en `normalizeBuildPlan`**; si no, se pierde al cambiar de build. |
| `builds-home.tsx`, `team-comp.ts` | Lista de builds (una fila por build), compo sugerida y Grupo (hasta 6 builds, `teamCoverage`). |
| `gear-audit-logic.ts` | Nota 0–100 de «Comparar equipo» frente a la propuesta del armador y huecos vacíos. |
| `set-forge-*.ts(x)` | Armador: busca el mejor conjunto según los objetivos. |
| `enchantments-*.ts(x)` | Engarces y esquirlas. Los valores salen de `shardValue`. |
| `character-sheet*.ts(x)`, `characteristics-*.ts(x)`, `passive-stats.ts` | Ficha del personaje, puntos de características y pasivos que cambian la ficha. |
| `forge-spells.tsx`, `build-deck.ts`, `spell-deck-ids.json` | Baraja de hechizos. El JSON se genera con `scripts/build-spell-deck-ids.mjs`. |
| `reader-logic.ts`, `reader-toggle.tsx` | Reconoce en el texto leído un recuadro de hechizo o de pieza y lo guarda. |
| `combat-*.ts(x)` | Pestaña Combate y puente con Tauri (`getTauriBridge`). |
| `guide-logic.ts`, `guide-panel.tsx` | Guía «¿Qué hago ahora?»: pasos siguientes a partir de la build, el inventario y el diario. Solo usa datos que la app ya tiene; no inventa mazmorras ni niveles del juego. |
| `farm-session*.ts(x)`, `combat/farm_session.rs` | Sesión de farmeo (kamas, XP de personaje y oficio, recolección) y su vista en el HUD. |
| `wakfu-skin*.ts(x)`, `combat/wakfu_theme.rs` | Aspecto de Wakfu: colores del tema de interfaz que el jugador tiene instalado (solo se leen sus colores) y los mobs animados con CSS. Las imágenes de mobs se cargan del CDN comunitario, nunca se empaquetan. |
| `characters-logic.ts`, `characters-panel.tsx` | Cuentas, servidores, bancos y personajes. Los oficios, los bonos y el inventario del personaje activo viven en los campos de arriba del `Workspace` (como la build activa); los demás, en `characters[].progress`. Las builds sin `characterId` son «Otras builds». |
| `job-window*.ts(x)` | Oficios › ventana como la del juego (recetas, cultivos, ✕ y !, XP con bonos). |
| `market-scan-logic.ts`, `market-scan-store.ts`, `market-scan.tsx` | Escaneo del mercado (el estado vive en `market-scan-store`, fuera de la pestaña: con una pantalla el panel se recoge en el orbe y el escaneo debe seguir; el orbe muestra «n/N» y ✓ o ?): página n/N, páginas repetidas, precio más bajo por pieza con fecha (`elioscope.market-prices`). `knownPrices` elige el precio **más reciente** entre escaneo y compras o ventas propias (a igual hora, propias > escaneo). Si no hay ninguno, usa el precio escrito en el Catálogo y, en último lugar, el «precio medio» leído del juego, que el juego no mantiene al día. Un escaneo nuevo reemplaza al anterior; dentro del mismo escaneo se guarda la oferta más barata. |
| `market-share-logic.ts`, `market-share.ts`, `supabase/migrations/003_market_prices.sql` | Precios compartidos por servidor: permiso propio (`elioscope.market-share`), servidor normalizado del personaje activo, `market_reports` solo admite inserciones y `market_latest` (mediana por instalación, cada 10 min) se lee. Apagado con `MARKET_SHARING_READY` hasta aplicar la migración. Gana el precio más reciente, propio o de la comunidad (`pickMarket`). |
| `upgrade-logic.ts`, `upgrade-panel.tsx` | Armador › «Mejorar mi build»: cambios de una pieza sobre lo equipado, puntuados con `setSheet`. El 📌 sobre una pieza puesta la bloquea. |
| `rare-piece-logic.ts` | ¿Vale la pena una reliquia o un épico? Compara la ficha con la mejor pieza normal del hueco y avisa de PA/PM que se pierden al equipar. |
| `dungeon-guide*.ts(x)`, `links.rs` | Guía › Mazmorras y Combate: reconoce la mazmorra por los monstruos y abre su sección de wakfu.guide traducida por Google (`wakfu-guide.translate.goog`) en la ventana `dungeon-guide` (no se puede incrustar: su CSP lo prohíbe). La ventana lleva el marco de libro de `guide-frame.js` (solo estilo; el texto de la página se lee con `textContent`) y su capacidad `capabilities/dungeon-guide.json` solo permite arrastrar, minimizar y cerrar esa ventana: ningún comando de Elioscope. Solo se abren direcciones de esos dos sitios. Sola solo se abre con la insignia de mazmorra leída en pantalla (`dungeonToOpenAlone`): por los monstruos se equivocaba fuera de mazmorras. Abierta así, se cierra sola 90 s después del combate (`close_dungeon_window`) y, si el jugador la cierra, no vuelve a abrirse en esa mazmorra. **No copiar su texto en la app**: es de sus autores, no de Ankama. |
| `combo-logic.ts`, `combo-editor.tsx` | Combate › Combos: orden de hechizos del turno por personaje, guardado en los ajustes del combate (`combos`, comando `combat_set_combo`). Hasta 4 por personaje, por nombre. El HUD repite `comboProgress` y `pickCombo` en JS (`hud_assets.rs`): cambia los dos a la vez. |
| `quests-logic.ts`, `quests.tsx` | Guía › Misiones de Wakfu: tabla `Quests` de wakfu.wiki.gg (API Cargo, CC BY-SA 4.0: citar siempre), cargada al usarla y guardada una semana. `connect-src` incluye la wiki. Los nombres en español salen de `i18n_es.jar` del jugador (`content.62.<id>`, cruzado por id con `i18n_en.jar`; recompensas por objetos 15, criaturas 7, títulos 34 y gestos 80; comando `game_quest_texts`), leídos al vuelo y nunca empaquetados. |
| `achievements-logic.ts`, `achievements.tsx` | Guía › Logros: tabla `Achievements` de wakfu.wiki.gg (CC BY-SA 4.0: citar siempre), cargada al usarla y guardada una semana, con marcas de «hecho» por personaje. Los logros comparten `content.62` con las misiones: con el juego instalado, sus nombres y descripciones salen en español del mismo `game_quest_texts`; sin él, en inglés. |
| `piece-list-logic.ts` | «Pegar código o lista de piezas» del Constructor: reconoce nombres de piezas (copiados de Zenith o de cualquier web) en el catálogo oficial. Nunca llama a la API de Zenith: rechaza peticiones que no vengan de su web. |
| `turn-sim-logic.ts`, `turn-sim.tsx` | Baraja › «Mi turno»: daño esperado del turno (veces por hechizo, PA, crítico). El daño base y los PA los escribe el jugador o los lee el modo lector (`spellBaseDamage`, que ignora los daños condicionales); no hay tabla de daños. «Como en mis combates» toma la media de lanzamientos por turno de los combates guardados (`typicalCasts`). |
| `build-undo-logic.ts` | Deshacer y rehacer la build abierta (Ctrl+Z / Ctrl+Y y botones): se registra en `persist` de `builder.tsx`, solo los campos de la build (`undoFields`); cambiar de build vacía el historial. En un campo de texto las teclas siguen siendo las del navegador. |
| `build-image-logic.ts`, `build-image.ts` | Resumen › «Exportar como imagen»: la build dibujada en un canvas, solo texto (las imágenes del CDN mancharían el canvas). `shareCanvas` (en `recap-image.ts`) la copia o la descarga. |
| `acquisition-logic.ts`, `acquisition-planner.tsx` | Builds › «Qué me falta para varias builds»: piezas de varias builds juntas, menos lo que ya tienes, agrupadas por cómo conseguirlas (`pieceOrigin`). |
| `tips-logic.ts`, `game-tip.tsx` | «Consejo del juego» en Guía › Qué hago: `content.156` de la instalación (comando `game_tips`), filtrados (`usableTip`) y sin repetidos. |
| `dungeon-notes-logic.ts` | «Lo que aprendiste aquí»: notas de una mazmorra sacadas del Diario del jugador, sin inventar nada. |
| `item-origin*.ts(x)` | De dónde sale cada pieza: quién la tiene, botín (tabla del CDN comunitario, cargada al usarla), Diario, precio y receta. |
| `launch-settings.tsx` | Botón de arranque y actualizaciones de la barra superior. |
| `combat-history*.ts(x)` | Diario › Historial (gráfico por personaje) y la cuadrícula «Hechizo × turno» de Combate. |

## 4. Trampas conocidas (no las «arregles» sin entenderlas)

- **Rotación de registros:** Wakfu corta `wakfu.log` cada ~1 MB, a veces en mitad de un combate. Al arrancar con un combate abierto, `seek_to_open_fight` busca su inicio también en `wakfu.log.1`. No la simplifiques para que mire solo un archivo.
- **Wakfu deja de escribir `wakfu.log` si falla su rotación:** pasó el 2026-12-09 con el archivo abierto por otro programa justo al cortarlo (quedó `.2` sin `.1`). El chat sigue (daño), pero se pierden turnos, aliados y combates; solo vuelve reiniciando Wakfu. `LogStall` (`combat/mod.rs`) lo detecta y avisa en Combate y en el HUD. Mientras tanto, el modo de emergencia (`adopt_remembered_ally`, `turn_tracker.rs`) toma como aliados a quienes lo fueron en combates guardados, solo con líneas de hechizo o daño (otras abrirían un combate fantasma). **Ninguna IA debe abrir el `wakfu.log` vivo** (grep, tail…) con el juego abierto: para saber si hay combate, mira `wakfu_chat.log`.
- **Tope de la cola (`PENDING_MAX_LINES`, `source.rs`):** solo se aplica a carpetas inactivas. La carpeta activa entrega todo, porque la vuelta atrás a un combate abierto son miles de líneas; con el tope, el combate perdía su inicio.
- **`START_SLACK` de 2 s** (`source.rs`): Windows redondea la hora de los archivos. Sin ese margen, un registro escrito justo al abrir Elioscope se ignora y una prueba de CI falla de vez en cuando.
- **Ajustes viejos** (`settings.rs`): `captures_default_applied` activa una sola vez «HUD visible en capturas» en ajustes anteriores a 0.1.15. Los campos nuevos llevan `#[serde(default)]` para que los ajustes viejos sigan cargando.
- **Scripts PowerShell:** se pasan con `-Command` desde Rust. En `reader-ocr.ps1`, el número de palabras de una línea de OCR se cuenta con `@(foreach …)`, porque `.Words.Count` falla de forma intermitente en PowerShell 5.1.
- **Modo lector:**
  - Las esquirlas se distinguen por su color naranja y los engarces por los símbolos de color junto al icono (rojo, verde, azul y amarillo, que es comodín).
  - El nivel de cada esquirla se deduce de su número con `shardValue`, que lo duplica en las ranuras donde vale doble.
  - Las líneas de engarce son **todas naranjas** (≈ 165, 119, 60); el icono verde, rosa o celeste delante es solo el de la estadística, no el color de la ranura. `Tint` decide por tono, no por brillo.
  - Las ranuras se leen por tono en la fila encima de la línea de tipo (`[Botas]`), o encima del precio si el OCR no leyó el tipo. Cada icono mide 17–19 px a 1080p.
  - Los elementos de «Dominio/Resistencia de N elementos» son iconos tras la palabra (`ReaderPixels.Elements`), por tono: fuego ≈ 22°, tierra 68°, agua 182°, aire 291°. Se guardan en `masteryElements`/`resistanceElements` de la pieza y `resolveRandomElements` los suma en la ficha.
  - La sublimación es la línea bajo el precio, antes de «Efectos». La gema morada de épicos y reliquias no lleva nombre: esa sublimación especial no se lee.
- **Servidor local del HUD** (`overlay_server.rs`, `127.0.0.1`):
  - Solo atiende peticiones con `Host` `127.0.0.1`, `localhost` o `[::1]` y su puerto, como defensa contra el DNS rebinding.
  - Solo los iconos llevan `Access-Control-Allow-Origin`. `/events` (el combate en directo) **no** debe llevarlo: cualquier web abierta podría leer los nombres y el daño.
  - Las acciones `/hud/*` exigen la cabecera `x-elioscope-hud`.
- **CSP de la ventana principal** (`tauri.conf.json`, `app.security.csp`): si la web empieza a cargar algo de un dominio nuevo, añádelo a la directiva que toque (`img-src`, `connect-src`…); no quites la CSP. `style-src` queda fuera de la modificación automática de Tauri porque sus hashes anularían `'unsafe-inline'` y romperían los estilos de React.
- **Escaneo del mercado:** el OCR da cada palabra de la cabecera («Nombre», «Precio»…) como línea propia; `Find-Table` busca la banda a la altura de «Precio» entre «Nombre» y «Precio». Varias piezas comparten nombre y nivel en rarezas distintas: el precio solo se guarda si el filtro de rareza del Mercadillo deja una (`pickVariant`).
- **Panel de escritorio:** se recoge solo al salir con Alt+Tab o Win+Tab (`panel-focus-logic.ts`); un clic en Wakfu lo deja abierto a propósito.
- **`hidden` en el HUD:** una regla general `[hidden] { display: none !important; }` evita que un `display: flex/grid` propio deje a la vista una caja oculta (pasó con el aviso del lector: una barra verde vacía sobre el HUD). No la quites.
- **Texto del registro en el HUD:** siempre con `textContent`, nunca con `innerHTML`, porque los nombres vienen del juego.
- **Lector y píxeles:** las comprobaciones de color están en C# dentro de `reader-ocr.ps1`. En PowerShell puro, con `GetPixel`, tardaban segundos por lectura.
- **Iconos de oficio:** el desktop los recorta del atlas `Craft-Icons-Big.tga` de `gui.jar` del jugador (`job_png`, orden fijo `JOB_ATLAS_ORDER`). Si el atlas cambia de forma no devuelve nada y la web usa la insignia del CDN.
- **Retratos de clase:** salen de la instalación de Wakfu del jugador (`combat_portrait_base`) y nunca se empaquetan con la app. Sin instalación se usa el emblema del CDN.
- **Textos del juego** (`game_assets.rs`): `i18n_<lang>.jar` del jugador está hoy en UTF-8 (antes Latin-1; `decode_properties` acepta los dos). Las explicaciones de estado (`state_descriptions`) usan el texto propio del estado o el del hechizo del mismo nombre con el id **más alto** (los hechizos rediseñados conservan el viejo). Se leen al vuelo; nunca se empaquetan.
- **Iconos de clase y objeto:** vienen del CDN de Ankama con `referrerPolicy="no-referrer"`. Si fallan, se ocultan sin romper la vista.
- **Mazmorras:** el registro no dice cuándo entras. La prueba fuerte es el cofre del jefe en el botín («Cofre de la Mazmorra X», `dungeon_of_chest`), que da el nombre y marca las salas anteriores seguidas (`claimRoomsForChests`). La insignia de pantalla puede fallar; un «no la vi» nunca borra un «sí».
- **Lector y catálogo:** el catálogo de objetos se carga al leer si aún no estaba. Antes solo se cargaba con el Constructor abierto y las lecturas de piezas se perdían sin aviso.
- **Animaciones:** las generales (entradas de vistas, botones, listas, orbe al cerrar) viven en un solo bloque al final de `globals.css` («Motion»), que también apaga todas con «reducir movimiento». Las propias de un componente (mobs, páginas del libro, latido del orbe) se quedan junto a su componente. Solo opacidad, transform y color. No animes al actualizar datos en directo, solo al montar. En entradas nuevas usa `backwards`, no `both`: `both` deja fijado `transform: none` y anula el `transform` propio del elemento.
- **Filtros por build** (`usePersistedState` con `scope`): el orden, la suma de dominios, los filtros de stats y el tipo de pieza del Constructor se guardan por build (`eq.sort.<build>`). Una build sin los suyos usa la clave compartida de antes, para no perder los filtros al actualizar. Los del Catálogo siguen siendo comunes.
- **Builds de nivel bajo:** `levelBracket` y el suelo `floor = 0` del armador están cubiertos por pruebas. Si cambias el comportamiento, cambia también las pruebas a propósito, no para que pasen.

## 5. Probar en local sin molestar al jugador

- Las compilaciones locales son de depuración. Arráncalas ocultas: `Start-Process -WindowStyle Hidden …elioscope-desktop.exe`.
- Reinicia solo entre combates, salvo que el dueño diga lo contrario.
- Para compilar sin cerrar la app que está abierta, renombra primero `target/debug/elioscope-desktop.exe`; Windows permite renombrar un exe en uso.
- El disco C: va justo de espacio y `target/` puede pasar de 20 GB. Si crece mucho, propón `cargo clean`.

## 6. Publicar una versión (solo si el dueño lo pide)

1. Antes de subir, ejecuta también `node scripts/browser-regression.mjs` en local (con Chromium/Playwright) cuando esté disponible en el equipo.
2. Sube la versión en `apps/desktop/src-tauri/Cargo.toml` y en `tauri.conf.json`, y ejecuta `cargo update -p elioscope-desktop --offline`.
3. Haz el commit y crea la etiqueta `vX.Y.Z`. Al subir la etiqueta se lanzan «Deploy Elioscope Web (GitHub Pages)», «Verify Elioscope on Windows» y «Build & Release Elioscope» (que publica `Elioscope-Windows-x64-setup.exe` y el manifiesto del auto-actualizador).
4. **Verificación obligatoria tras el push:** después de subir cualquier despliegue o etiqueta `vX.Y.Z`, comprueba en GitHub Actions (`https://api.github.com/repos/kennentdva/Elioscope/actions/runs`) que los workflows terminen en `success` y confirma al dueño si la actualización quedó realmente activa (o corrige de inmediato cualquier fallo antes de darla por publicada).

## 7. Comentarios en el código

- Comenta el **porqué**, no el qué. Bien: «2 s de margen porque Windows redondea la hora del archivo». Mal: «suma a y b».
- Si cambias código que tiene un comentario, actualiza también el comentario. Un comentario falso es peor que no tener ninguno.
