# Hoja de ruta de Sets

Revisión del 7 de diciembre de 2026. La comparación usa funciones expuestas públicamente y documentación de sus autores. La precisión de las fórmulas y su paridad con el cliente requieren pruebas por parche.

## Constructores y planificadores

| Herramienta | Qué pude comprobar | Qué conviene aplicar |
| --- | --- | --- |
| WakLab | Formulario con PA, PM, alcance, resistencias, crítico y objetos fijados o excluidos. El sitio anuncia comparar hasta 100 combinaciones en la búsqueda normal. | **Alta.** Distinguir requisitos de preferencias y explicar los compromisos entre resultados. Mostrar las garantías que el motor pueda demostrar. [Constructor](https://wak-lab.com/NouveauBuild.dc) · [Optimización](https://wak-lab.com/) |
| Wakfuli | Builds públicos, adquisición de piezas y lista de fabricación con ingredientes. | **Alta.** Convertir los faltantes en un plan de compra o fabricación con el inventario del jugador. [Builds públicos](https://wakfuli.com/builder/public) · [Herramientas](https://wakfuli.com/tools) |
| Stratfu | Comparación de variantes, desglose de estadísticas e importación anunciada desde Wakfuli, Zenith y Gearfu. | **Alta.** Comparar equipo actual y propuesta por ranura. Explicar de dónde salen las diferencias de PA, PM y resistencia. [Constructor](https://stratfu.fr/builder/) |
| Gearfu | Fichas, filtros detallados, procedencia de piezas y exportación a Zenith. | **Media.** Elegir casos de equipo con requisitos particulares y comprobarlos en Wakfu. Revisar los permisos antes de incorporar material del repositorio. [Constructor](https://naquos.github.io/Gearfu/) · [Repositorio](https://github.com/Naquos/Gearfu) |
| StasisBuilder | Agrupa materiales y permite decidir cuáles fabricar, comprar o marcar como poseídos. Identifica sus sublimaciones de referencia como excluidas del cálculo de estadísticas. | **Alta para faltantes.** Conectar Sets con Oficios e indicar qué efectos cubre el cálculo. [StasisBuilder](https://stasisbuilder.fr/index.html) |
| Waksim | Constructor en español, engarces, sublimaciones, barajas y simulador de rotaciones. Anuncia importación desde Wakfuli y Zenith. | **Posterior.** Revisar terminología, intercambio y simulación. Contrastar la cobertura de efectos con el juego. [Waksim](https://waksim.com/?lang=es) |
| Zenith | Fichas públicas compartibles de equipo, estadísticas, aptitudes y barajas. | **Referencia.** Reproducir una ficha y contrastar el resultado en el mismo parche. [Ficha pública de un Steamer 110](https://zenithwakfu.com/builder/svvhk) |
| Wakfu Forja | Entrada por clase, franja y rol. Recomendaciones orientativas por ranura y reglas documentadas. | **Referencia de navegación.** Pedir primero clase, nivel y objetivo. Validar después el conjunto completo. [Wakfu Forja](https://wakfu-forja.lat/en/builds) |
| Wakfu Space | Comparadores y diferencias de objetos y recetas entre parches. | **Referencia.** Diseñar avisos para los sets afectados por un cambio de catálogo. La autorización de redistribución que describe el sitio corresponde a su propio servicio. [Cambios por parche](https://wakfu.space/en/game-updates) · [Términos](https://wakfu.space/en/terms) |
| Codex Chronicles | Guardado local, fijaciones y avisos de cobertura. La página declara catálogo 1.93.1.62. | **Referencia de UX.** Facilitar guardar y reabrir un conjunto. Usar catálogos del mismo parche para comparar estadísticas. [Constructor](https://codexchronicles.com/guide.html?jeu=wakfu&p=builds) |

MethodWakfu aporta una guía para preparar pruebas de colores, orden de engarces y sublimaciones. Su Builder original y Craftkfu cerraron en 2021. [Guía de encantamiento](https://methodwakfu.com/optimisation/enchantement/) · [Anuncio del cierre](https://methodwakfu.com/accueil/actualites/arret-du-builder-et-de-craftkfu/)

## Código y datos

- **Watson.** Código Go con licencia MIT que documenta cómo extraer criterios y ranuras de engarce desde datos de la instalación. Vale la pena contrastar algunos criterios con el parche local y adaptar la parte comprobada a Rust. [Paquete y licencia](https://pkg.go.dev/gitlab.com/pshw/watson) · [Tipo Item](https://pkg.go.dev/gitlab.com/pshw/watson/data#Item)
- **Wakfu Autobuilder.** Solver CP-SAT en Kotlin. Documenta condiciones de equipo y cómo comunicar una cota de calidad. Útil como contraste y para elegir casos de prueba. Permiso y procedencia de archivos pendientes de verificar. [Repositorio](https://github.com/CharlyRien/wakfu-autobuilder) · [Historial](https://github.com/CharlyRien/wakfu-autobuilder/blob/main/CHANGELOG.md)
- **Wakfu Builder Assistant.** HiGHS/MILP en WASM y pruebas de paridad documentadas. El README declara MIT. Verificar su alcance antes de incorporar código. [Repositorio](https://github.com/gabriel20x/wakfu-builder-assistant)
- **wakfu-optimizer.** Solver Python con licencia MIT en el repositorio. Evaluar las funciones puras y sus pruebas después de verificar la procedencia del material usado en cada caso. [Repositorio](https://github.com/Duperopope/wakfu-optimizer)
- **Datos de equipo.** Mantener el catálogo versionado de Ankama. El snapshot local 1.94.3.65 carece de condiciones completas de equipo. Registrar versión, fuente y prueba para cada condición incorporada. [Enciclopedia de Wakfu](https://www.wakfu.com/en/mmorpg/encyclopedia) · [Matriz previa](<Matriz de herramientas de Wakfu.md>)

El set se guardará por IDs de objeto y versión del catálogo para poder abrirlo y editarlo sin servicios comunitarios. Para integrar código, fijar la revisión y conservar licencia y atribución.

## Punto de partida de Elioscope

- El plan guarda localmente el equipo actual por ranura, la propuesta aceptada, el nivel, las metas, el presupuesto, las aptitudes básicas y las fijaciones. El Constructor ya busca en el índice local de Wakfu por nombre, ID y ranura. El comparador muestra PA, PM, crítico y resistencia mínima. Falta comparar una pieza antes de equiparla y mantener esa información a la vista al buscar. [Modelo del plan](../apps/web/app/builder-data.ts) · [Constructor](../apps/web/app/builder.tsx) · [Comparador](../apps/web/app/set-comparison.tsx)
- El solver Rust/WASM ya distingue existencias, compra y cotización pendiente. Informa límite de búsqueda y presupuesto verificado. El formulario actual envía PA/PM como requisitos y resistencia/crítico como preferencias. Mantiene deshabilitadas runas y sublimaciones. [Entrada del solver](../apps/web/app/builder-logic.ts) · [Resultado del solver](../packages/core/src/build_solver.rs)
- El Libro ya calcula gasto confirmado por conjunto y Oficios calcula ingredientes faltantes. Ambos pueden integrarse en la lista de faltantes de un set guardado. [Constructor y Libro](../apps/web/app/builder.tsx) · [Oficios](../apps/web/app/professions-logic.ts)

## Estructura del Constructor

Las cinco vistas trabajan sobre el mismo set. El set activo, sus ranuras y un resumen de estadísticas siguen a la vista al cambiar de tarea. La distribución se adapta al tamaño de la ventana. Los filtros se pueden plegar y las acciones de uso ocasional quedan en el detalle de la pieza o de la propuesta. Usar símbolos reconocibles junto a las abreviaturas, empezando por la estrella azul de PA. Incluir los recursos originales de Wakfu cuando se haya comprobado el permiso de distribución.

| Vista | Acciones |
| --- | --- |
| **Equipo** | Elegir una ranura, buscar por nombre o ID, filtrar por rango de nivel, tipo, rareza y estadísticas disponibles, limpiar filtros, abrir una ficha y equipar desde el resultado. Mostrar cuánto cambia cada estadística frente a la pieza actual y qué otra ranura afecta. |
| **Aptitudes** | Repartir puntos con controles de suma y resta, ver el saldo por categoría y actualizar las estadísticas del set. Aplicar límites comprobados para el nivel y el parche elegidos. |
| **Hechizos** | Elegir la clase, montar su baraja y sus pasivas, y reabrir ambas con el set. Incorporar la calculadora contra una resistencia elegida una vez verificados los efectos del hechizo. |
| **Encantamientos** | Seleccionar una pieza, editar sus engarces y comprobar color, orden y nivel. Mostrar las sublimaciones compatibles y el efecto que se ha podido calcular. |
| **Resumen** | Revisar equipo, aptitudes, baraja y encantamientos. Comparar variantes, abrir faltantes en Oficios, consultar gasto confirmado y estimación, y exportar el conjunto. |

Los filtros, la ranura activa y la pieza inspeccionada son estado de pantalla. La vista previa se calcula sobre una copia del equipo actual. Al equipar se guarda el cambio por ranura en IndexedDB. Las variantes futuras tendrán su propio estado dentro del set. El lector de catálogo seguirá siendo local y el solver conservará su entrada de candidatos revisados. La ficha distinguirá las estadísticas registradas de los efectos o condiciones que todavía requieren verificación.

## Orden de implementación

| Orden | Entrega | Criterio de aceptación |
| ---: | --- | --- |
| 1 | **Equipo en una sola pantalla.** Compactar la armería y poner búsqueda y equipamiento al alcance. Añadir ficha con ratón y teclado, filtros y comparación previa. | En 960 × 660, elegir la ranura de arma de un set nivel 170, filtrar, ver diferencias de PA/PM/crítico y resistencias, y equipar sin cambiar de pantalla. El resumen responde y el set se recupera al reabrir. |
| 2 | **Reglas de reemplazo.** Reutilizar las condiciones de equipo verificadas y validar el cambio completo antes de guardarlo. | Si un arma de dos manos obliga a retirar la segunda mano, la vista previa identifica la pieza afectada. Cancelar conserva todo. Confirmar aplica ambos cambios juntos. Cubrir copia duplicada, épico, reliquia y condición pendiente. |
| 3 | **Aptitudes.** Dar una vista propia a los puntos y añadir categorías conforme se verifiquen sus reglas. | Se conserva lo guardado por usuarios anteriores. Las cifras coinciden con un personaje real para un nivel y parche documentados. Los límites y el saldo se comprueban al editar. |
| 4 | **Resumen útil.** Pasar faltantes elegidos a Oficios, enlazar compras asignadas y comparar propuestas. | Dos ranuras consumen las copias necesarias. Los kamas pagados salen del Libro. Un objeto sin precio se muestra por cotizar y el presupuesto queda sin confirmar. El resultado del solver distingue inviabilidad y límite de búsqueda. |
| 5 | **Baraja y hechizos.** Guardar la selección por clase y nivel. Conectar después la calculadora al set activo. | Al reabrir se mantienen las selecciones y se señalan los hechizos incompatibles. La calculadora indica qué reglas y efectos se incluyeron. |
| 6 | **Engarces, sublimaciones y exportación.** Ampliar efectos comprobados, guardar la configuración por pieza y exportar en un formato local versionado. | Los casos de color, orden y límites están cubiertos por pruebas. El exportado se reabre con los mismos IDs y señala objetos ausentes o cambios de parche. |

### Alcance de la próxima sesión

**Estudio visual pendiente para el 8 de diciembre.** Revisar la paleta, la iconografía de estadísticas, la tipografía, los marcos y las texturas de Wakfu. Proponer una dirección visual para Elioscope y probarla primero en el Constructor, con especial atención a la legibilidad y al espacio disponible en 960 × 660.

1. Usar un set real de nivel 170 o un caso reproducible del índice local para medir el recorrido actual.
2. Implementar la etapa 1 y probarla con teclado y ratón en una ventana de 960 × 660.
3. Probar el reemplazo con un arma de dos manos y una segunda mano ocupada. Si el dato de bloqueo está verificado, completar esa parte de la etapa 2.
4. Ejecutar pruebas de Node, TypeScript y exportación web. Si se solicita comprobar escritorio, compilar en debug y abrir entre combates. El commit y el push requieren autorización.

Las primeras comprobaciones cubrirán crecimiento del catálogo sin pérdida de búsquedas por ID, cambios de set sin mezclar equipo y persistencia tras recargar. La prueba con un personaje real confirmará qué estadísticas coinciden y qué reglas necesitan más evidencia.
