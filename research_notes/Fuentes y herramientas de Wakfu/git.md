# Repositorios y piezas técnicas de Wakfu

## Qué código puede reutilizar Elioscope

### Takeaway

TakTik es la integración inmediata más sólida. Tiene una licencia MIT verificable, implementa lectura pasiva de logs en Rust/Tauri y Elioscope ya contrastó su gramática de lanzamientos con muestras propias. Hay alternativas valiosas para contraste del solver sin necesidad de adoptar sus arquitecturas.

### Cited Findings

- TakTik, revisión `2694289a41ecfa7fe27d61ebe3ccdf96db2631a1` del 6 de diciembre de 2026, declara MIT e incluye el texto íntegro y el aviso de Utruna. `log_lang.rs` normaliza formatos de combate EN/ES. `turn_tracker.rs` incluye patrones de turno, fin de pelea, experiencia, botín e invocaciones y `fight_recap.rs` implementa un resumen. `log_reader.rs` es la referencia para lectura continuada. [Repositorio fijado](https://github.com/Utruna/TakTik/tree/2694289a41ecfa7fe27d61ebe3ccdf96db2631a1) · [Licencia](https://raw.githubusercontent.com/Utruna/TakTik/2694289a41ecfa7fe27d61ebe3ccdf96db2631a1/LICENSE)
- La ficha de Wakfu Builder Assistant documenta un solver MILP HiGHS/WASM en un Worker, un catálogo compilado desde el CDN y pruebas de paridad con el motor anterior. En el árbol de `b8ce2e26ea3890f521df75e57ce950f5268cd476`, del 30 de julio de 2026, existen `frontend/src/lib/solver/solverModel.js`, `solver.js`, `frontend/src/workers/solver.worker.js` y `frontend/tests/solver.test.mjs`. El README declara MIT, pero el árbol carece de un archivo de licencia o aviso completo detectado y la API de GitHub devuelve licencia nula. [README](https://github.com/gabriel20x/wakfu-builder-assistant) · [Árbol de la revisión](https://api.github.com/repos/gabriel20x/wakfu-builder-assistant/git/trees/b8ce2e26ea3890f521df75e57ce950f5268cd476?recursive=1)
- Wakfu Autobuilder usa Kotlin y Google OR-Tools CP-SAT, declara exportación a enlaces Zenith y tiene módulos `SolverModel.kt`, `DamageObjective.kt`, `ZenithBuilder.kt` y `ZenithShardPlanTest.kt`. La revisión `a472137317ead15dbbd16034612482ca10598d2d`, del 4 de diciembre, incluye una nota que identifica sus datos como 1.94 y explicita cambios de estadísticas y equipo. Su `item-criteria.json` trae 1.073 registros, comprobado leyendo el archivo. El primer registro indica `itemId: 2022`, `uniqueEquipped: true` y una condición de exclusión de copias. El README presenta un encabezado de licencia sin contenido y el árbol no trae revalidación de licencia. [Repositorio](https://github.com/CharlyRien/wakfu-autobuilder) · [Nota 1.94](https://raw.githubusercontent.com/CharlyRien/wakfu-autobuilder/a472137317ead15dbbd16034612482ca10598d2d/changes/1.20.0/game-data-1-94.properties) · [Archivo de criterios](https://raw.githubusercontent.com/CharlyRien/wakfu-autobuilder/a472137317ead15dbbd16034612482ca10598d2d/autobuilder/src/main/resources/item-criteria.json)
- Nexus Wakfu Companion documenta lectura local del log en navegador, estadísticas persistidas, Picture-in-Picture y seguimiento de XP y kamas. La revisión `c6e7891459608634c08bdf2b2050e9c3d248c0e0` es del 11 de febrero de 2026. En ese árbol no se encontró archivo de licencia. La atribución indirecta figura como incompleta en el README. [Proyecto](https://github.com/Nexus-Hub/Wakfu-Companion/tree/c6e7891459608634c08bdf2b2050e9c3d248c0e0)

### Inferences

- Validar primero adaptaciones MIT de TakTik para completar combate. Mantener separados hechos explícitos y correlaciones. Una implementación que correlacione por contexto puede estar usando inferencias útiles, pero eso requiere medición en registros controlados antes de convertirlas en cifras.
- Usar ambos solvers como referencias funcionales, fijando misma versión, catálogo, condiciones, aptitudes y objetivos. Comparar resultados y legalidad en lugar de sustituir directamente Rust. Para incorporar fragmentos literales del primero, aclarar el aviso MIT completo y la titularidad. Para el segundo, buscar una licencia expresa.
- El catálogo de criterios de Autobuilder señala que una clasificación útil ya existe. En ausencia de licencia clara del código y derechos suficientemente documentados sobre procedencia y datos, usarlo para priorizar casos de verificación contra cliente o documentación. Una condición no publicada en el JSON oficial sigue siendo desconocida para Elioscope hasta confirmación.

### Gaps

- Cobertura exacta y paridad con el parche de CDN instalado de cada conjunto de pruebas. El número 1.94 en documentación no fija el número de compilación del export.
- Cobertura PT de los patrones de TakTik. No hay prueba real PT publicada identificada para esta adaptación.
- Permisos, contrato vigente y estabilidad de la integración Zenith. El código de un integrador comunitario acredita un precedente, no una API oficial de Ankama ni un contrato abierto de Zenith.

## Qué herramientas resuelven datos, mapas y mercado

### Takeaway

Hay repositorios comunitarios para enriquecer catálogos y experimentos de OCR, pero ninguno aporta evidencia de una API oficial de precios o de historial privado. Lo utilizable depende de la procedencia y del alcance de cada dato.

### Cited Findings

- Naquos/Gearfu-resources tiene una revisión del 6 de diciembre de 2026, `9ef5568e72910099e86a0d3f723aab473b9bd900`, con archivos para razas, mazmorras, drops, familias de monstruos y jefes. No apareció licencia en el árbol. Stratfu/StasisBuilder identifica Gearfu como espejo comunitario, no como fuente oficial. [Gearfu-resources](https://github.com/Naquos/Gearfu-resources/tree/9ef5568e72910099e86a0d3f723aab473b9bd900) · [Créditos de StasisBuilder](https://stasisbuilder.fr/index.html)
- Wakassets publica iconos e ilustraciones por ID gráfico. Su README reconoce el copyright de Ankama y presenta los recursos para proyectos comunitarios no comerciales. La procedencia de los recursos se evalúa por separado de la licencia del código de un proyecto. [Wakassets](https://github.com/Vertylo/wakassets)
- ViictorD/wakfu-map tiene código de un mapa web, pero requiere dos repositorios privados en la preparación de mapas y SQL y carece de ciertos recursos gráficos. El último commit que devuelve GitHub es `6946f1d`, del 20 de diciembre de 2022. [Mapa y requisitos](https://github.com/ViictorD/wakfu-map/tree/6946f1d9be41499dbeeb228bb5fe1cca3852f9e8)
- Pixel-OCR es un prototipo discontinuado de reconocimiento de pantalla del mercadillo de Wakfu. Explica capturas sin compresión, regiones ancladas, tipografía y confusiones concretas entre caracteres. La revisión `237e55490e8b574af1c4e33d2827729569da642e` es del 10 de marzo de 2025, sin licencia en el árbol. [Proyecto y limitaciones](https://github.com/ambroiseRabier/Pixel-OCR/tree/237e55490e8b574af1c4e33d2827729569da642e)
- Watson es una librería Go que documenta lectura de datos binarios instalados o del CDN del launcher, verificación por hash, caché de versiones y fallo explícito al cambiar un esquema incompatible. El registro de Go marca la revisión `069ce7f89f65` del 3 de noviembre de 2026 como MIT. wakfu-bdata ofrece otro lector binario en Rust, revisión `174f342` de abril de 2026, sin licencia aclarada. [Watson y documentación del código](https://pkg.go.dev/gitlab.com/pshw/watson@v0.0.0-20261103214842-069ce7f89f65) · [wakfu-bdata](https://github.com/jac3km4/wakfu-bdata/tree/174f3423f3c381fe93cc777260267cf8729227bd)
- STAKK se publica con licencia GPL-3.0 y documenta funciones de launcher alternativo, importación de cuentas y réplica de clics. La GPL regula redistribución de su código y no sustituye la autorización de Ankama. Las funciones activas de cuenta o juego no encajan con el diseño pasivo. [STAKK y licencia](https://github.com/vDAKK/stakk-open-source)
- Zenith es un builder comunitario. Stratfu y Waksim anuncian importación entre builders y StasisBuilder ofrece una lista de compra y crafteo. Estas son referencias del recorrido que el jugador ya conoce. [Zenith](https://zenithwakfu.com/) · [Stratfu](https://stratfu.fr/builder/) · [Waksim](https://waksim.com/) · [StasisBuilder](https://stasisbuilder.fr/index.html)

### Inferences

- La clasificación de fuentes útil para Elioscope es dato estático oficial, enriquecimiento comunitario identificado, observación real de pantalla y confirmación humana del movimiento. El prototipo Pixel-OCR demuestra el primer tipo de captura visual de ofertas. Una oferta puede caducar o nunca ejecutarse, así que su precio se guarda como observación y el libro personal requiere evidencia independiente.
- Utilizar los criterios, drops y jefes como lista de preguntas a verificar. Tomar la estrategia de esquema estricto y versión fijada de Watson como patrón de ingeniería para la ingesta JSON existente, sin introducir un lector binario durante esta etapa.
- Evitar depender de una base de mapas incompleta o de arte redistribuido sin aclarar condiciones. Priorizar marcadores locales sobre una referencia cartográfica cuya fuente esté documentada.

### Gaps

- No se verificó OCR con una operación real visible en la interfaz 1.94. No se evaluó el código de Pixel-OCR en ejecución ni se midió su exactitud.
- No se verificó una licencia de redistribución para el contenido derivado de Gearfu, iconos, tablas de drops o datos binarios. La licencia MIT del software Watson no resuelve los derechos del contenido leído.
- No se verificó una API pública oficial de órdenes activas, transacciones o cuenta. Estas fuentes comunitarias no demuestran su existencia ni pueden probar su inexistencia absoluta.
