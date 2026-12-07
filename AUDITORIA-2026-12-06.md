# Auditoría de Elioscope · 6 de diciembre de 2026

**Decisión de pausa.** Antes de ampliar el producto, contrastar lo que muestra Elioscope con el historial visible de Wakfu. Los mayores riesgos para el jugador son llevar mal los kamas, recomendar una pieza vendida y presentar un conjunto imposible como alcanzable. Todos los hallazgos siguientes quedan abiertos.

## Resultados reproducidos sin modificar el proyecto

| Prioridad | Caso | Resultado observado | Comportamiento esperado |
| --- | --- | --- | --- |
| Alta | Pasar «12 500 kamas» o «12 500 kamas» por el patrón de sugerencias del OCR | Propone 500. Con «12.500 kamas» propone 12.500. El jugador aún puede corregirlo antes de confirmar. | Reconocer el importe completo o dejar el campo vacío si es ambiguo. |
| Alta | Usar las funciones de importación, fusión y exportación de la web con dos compras de distintos servidores y perfiles | El archivo de salida contiene ambas compras bajo `local/principal`. Se pierde su procedencia. | Mantener los libros separados durante toda la ida y vuelta. |
| Alta | Leer el mismo aviso de venta de 8.000 K con dos fechas finales consecutivas e incorporar ambos resultados | El motor acepta dos identificadores y suma 16.000 K. La interfaz propone inicialmente la fecha de hoy. | Avisar de una posible reimportación con fecha distinta y permitir revisar el conflicto. |
| Alta | Resolver un personaje de nivel 1 con aportes manuales de +10 PA y +10 PM y metas de 16 PA y 13 PM | El WASM devuelve `optimal`, 16 PA, 13 PM y cero piezas. | Validar el presupuesto de aptitudes por nivel o presentar el resultado como simulación con aportes sin verificar. |
| Media | Analizar dos veces seguidas el combate de muestra, de dos turnos | Cuenta dos combates terminados pero devuelve solo dos filas de turno. Suma los turnos de igual número. | Separar combates y turnos para explicar el daño de cada pelea. |

Referencias de implementación: `market-review.tsx` (sugerencia de importe), `builder-logic.ts` (libro y aportes), `market_log.rs` (fecha e identificador) y `combat-logic.ts` (agrupación de turnos).

## Riesgos identificados al seguir el código

- **Inventario tras una venta.** La confirmación de compra añade unidades y la venta conserva la cantidad anterior. Si el jugador compra su única pieza y después la vende, el optimizador aún puede recomendarla como propia. Hace falta distinguir una venta histórica de una salida del inventario actual y mostrar cómo se contabiliza. Véase `apps/web/app/builder.tsx`, función pasada como `onTrade`.
- **Gasto por conjunto.** Las compras asignadas desde la interfaz comparten el identificador fijo `current-build`. Cambiar el nombre y las piezas del set conserva los gastos atribuidos al anterior. El jugador necesita conjuntos identificables para comparar inversiones.
- **Pérdida potencial de datos locales.** Dos pestañas pueden cargar el mismo estado y guardar copias completas en la clave `current`. La última escritura puede borrar una compra o entrada del diario añadida en la otra. Un fallo de lectura también habilita el guardado del estado inicial. Falta una prueba aislada de concurrencia y recuperación. Véanse `builder-data.ts` y los efectos de carga y guardado de `builder.tsx`.
- **Confirmación duplicada o errónea.** Cada transcripción recibe un UUID nuevo. Confirmar dos veces la misma fila del historial puede duplicar la operación. La pantalla permite conciliar una venta con un aviso, pero carece de un recorrido directo para deshacer una confirmación equivocada. El historial visible puede contener operaciones pasadas que el jugador ya registró.
- **Cobertura de artículos.** El formulario de venta solo ofrece equipo del catálogo activo. El índice local contiene 6.708 piezas revisables, pero una revisión manual fija condiciones y familia única a nulo. Un recurso que se vende mucho puede quedar fuera del ranking y una pieza con restricciones puede generar un set inadecuado. Conviene separar el catálogo de artículos comerciables del subconjunto autorizado para optimizar.
- **Distribución y continuidad.** La preparación del índice web captura cualquier excepción y puede terminar con un índice anterior o ausente. Esta carpeta tampoco tiene historial Git accesible. Falta probar instalación limpia, actualización de parche y recuperación de datos con la aplicación distribuida.

## Cobertura y límites

Se contrastaron los dos documentos maestros de Drive, la memoria del proyecto, la migración y los recorridos de ingesta, catálogo, constructor, inventario, libro, combate, diario y captura. La migración declara 15 tablas y activa RLS en ellas. En esta auditoría no se volvió a consultar producción ni se probaron políticas con dos usuarios.

Se ejecutaron 15 pruebas Node/WASM de lógica web y catálogo y 30 pruebas de los binarios Rust ya compilados. Todas pasaron. Se usaron pruebas en memoria para los cinco casos de la tabla. La compilación de Windows y la prueba anterior de captura usaron una ventana sintética. La exactitud del OCR en el renderizador de Wakfu, las fórmulas contra combates controlados y el comportamiento con varios clientes siguen sin validación en juego.

El diario actual admite registro manual y exportación JSON. La guía por ranura según clase y rol, el diario automático, el mapa local, la lectura de hoja de personaje, el overlay en vivo y el SQLite integrado en escritorio siguen pendientes. El botón de captura rechaza varias ventanas candidatas. En esta revisión no se midieron rendimiento real, accesibilidad integral ni costes de operación.

## Próxima sesión con el juego abierto

1. Mostrar el historial de mercado con una operación existente. Anotar objeto, unidades, fecha, servidor y si el precio visible corresponde a una unidad o al lote. Usar solo los campos necesarios para la comparación.
2. Abrir «Libro y Logs» y pulsar «Leer ventana de Wakfu». Comparar el texto visible, la línea reconocida y los campos sugeridos **antes de confirmar**. Si falla, distinguir entre detección de ventana, captura vacía, reconocimiento y extracción de importes.
3. Contrastar esa operación con el registro local. Documentar si identifica objeto, cantidad, importe o únicamente un aviso agregado. No deducir una compra a partir de una oferta publicada.
4. En un perfil de prueba aislado, comprobar el efecto de una compra y una venta sobre inventario, coste del set y ranking. Reabrir Elioscope y repetir la importación. Los totales esperados deben seguir cuadrando.

La prueba puede empezar con el historial existente, sin comprar ni vender en el juego. La implementación queda en pausa.

## Seguimiento de la partida real

- En el primer tramo disponible de la sesión de Moon 171 (12:22:35 a 12:25:17) el registro añadió 112 líneas en el canal de combate. WASM reconoció 16 eventos de daño y dos aplicaciones de estado. Los 16 daños quedaron sin atacante atribuido. Entre las líneas restantes hay lanzamientos y cambios de recursos. Esta muestra confirma lectura durante la partida y deja pendiente validar atribución y límites de combate.
- Se corrigió la sugerencia que reducía «12 500» a 500. Pasan las pruebas con separadores de miles por punto, espacio normal o espacios inseparables. Un importe ambiguo queda vacío. La comparación con el historial de mercado de Wakfu sigue abierta.
- Se corrigió la agrupación de turnos entre combates. En una lectura posterior del registro activo se conservaron 314 golpes, repartidos en siete segmentos de daño con seis cierres explícitos. Entre las líneas añadidas desde Moon hubo 43 golpes sin cierre reconocido. No se observaron marcadores numerados de turno en esas muestras. Las menciones a turnos eran texto de combate y el informe muestra «Turno sin detectar».

## Correcciones del libro local verificadas

- Un libro vacío adopta el servidor y el perfil del primer JSON importado. Después bloquea archivos de otros ámbitos con un mensaje que identifica ambos. Los libros anteriores sin procedencia siguen como local/principal. La interfaz aún tiene un solo libro por espacio.
- Las mutaciones se aplican al último estado dentro de una transacción IndexedDB. Se probó con dos pestañas que partían del mismo estado. Cada una importó un movimiento y el JSON exportado incluyó ambos con su procedencia. La vista de otra pestaña puede requerir recarga.
- La venta revisada permite descontar del inventario y bloquea el descuento cuando faltan unidades. El ajuste y el movimiento se guardan juntos. Una venta histórica puede registrarse dejando desmarcada la casilla. La prueba de navegador compró dos unidades, registró la venta, descontó ambas y comprobó que los movimientos seguían guardados al reabrir la pantalla.
- Se corrigió el gasto acumulado bajo un único identificador. La app guarda conjuntos independientes y mantiene las asignaciones antiguas bajo el conjunto original. La prueba aislada registró 4.200 K en el conjunto original y 9.000 K en uno nuevo. Comprobó ambos importes al cambiar de conjunto y recargar, con dos unidades en el inventario común.
- El historial permite corregir el importe del lote. En Edge se cambió una compra de 4.200 a 5.100 K y se comprobó el total del conjunto tras recargar. También se rechazó subir una venta conciliada de 2.500 a 3.000 K y se verificó en IndexedDB que el importe original seguía guardado. Siguen pendientes la corrección de cantidades y la detección de confirmaciones manuales duplicadas.
- La prueba posterior en Edge corrigió la cantidad de una compra de una a dos unidades y comprobó que las existencias aumentaban en una unidad. La confirmación de una operación coincidente dejó intacto el libro hasta registrar expresamente otra operación distinta. También se probó la búsqueda por ID y el filtro de compras. La coincidencia por minuto es una advertencia para la transcripción del historial y puede agrupar operaciones legítimas iguales. La comprobación del OCR con el historial real sigue pendiente.

## Prueba con el mercadillo real de Wakfu

La captura puntual de la ventana de Wakfu funcionó. En «Historial» se observaron las columnas Fecha, Nombre, Nivel, Encantamiento, Cantidad y Precio, con el estado en una etiqueta de color dentro de la fila. Se comparó el OCR con la imagen del juego primero con el filtro «Todos» y después con «Vendidos».

- El OCR leyó nombres, cantidades y precios alineables por posición vertical. La extracción de texto plano separó las celdas de cada operación. El siguiente lector debe conservar las coordenadas y agrupar por fila y por encabezado.
- El reconocimiento omitió etiquetas «Vendido» y «No vendido» visibles y el símbolo de kamas. Usar el filtro o el estado solo si se pueden verificar. Leer el número bajo «Precio» sin exigir que el OCR reconozca el icono.
- Una fecha con día numérico se reconoció con una letra. Mantener el campo pendiente de revisión en esa situación. Las filas visibles solo mostraron fecha, sin una hora o un identificador de operación.
- Se comprobaron visualmente dos ventas distintas con la misma fecha, objeto, cantidad e importe aparente. La futura importación debe conservar multiplicidad y resolver el solapamiento entre lecturas. Una coincidencia de esos cuatro campos no basta para fusionar ventas.
- Los importes de varios lotes fueron divisibles exactamente por su cantidad. Esto concuerda con un precio por lote, pero el encabezado solo muestra «Precio». Antes de automatizar, confirmar el significado en la versión 1.94 con una venta cuyo importe abonado se conozca.

La prueba fue de solo lectura. Los ejemplos de esta nota describen la estructura y los errores sin copiar el historial personal.

## Correcciones aplicadas tras la revisión

- **Reimportación de avisos con fechas consecutivas:** `findShiftedSaleNotices` detecta avisos con misma hora, unidades e importe en otro día (±2 días) y pide confirmación explícita en «Libro y Logs» antes de añadirlos.
- **Aptitudes fuera de presupuesto por nivel:** `aptitudeLimitWarnings` comprueba los topes reales por nivel (PA/PM mayores, resistencia plana e índice de crítico) y marca la sección de aptitudes y el resultado propuesto como simulación sin validar cuando se exceden.
- **Entradas controladas y mensajes de catálogo:** el título del conjunto y las copias de inventario usan estado local durante la edición para evitar saltos de cursor con IndexedDB; las acciones de catálogo esperan confirmación de persistencia antes de mostrar éxito.
- **Lectura de combate y truncado:** `read_active_combat_log` decodifica `wakfu_chat.log` línea a línea para no fallar por bytes no UTF-8 en otros canales, y el analizador web avisa cuando la vista previa del log está truncada a 50.000 caracteres al límite de línea.
- **Índice web y control de versiones:** `stage-engine.mjs` solo ignora `ENOENT` si falta `gamedata/` (dejando fallar errores reales de JSON/esquema) y se inicializó Git con la base actual verificada (35 pruebas Rust, 30 pruebas Node/WASM y compilación estática web).

## Combate en vivo · estado tras las pruebas con el juego (noche del 6 de diciembre)

Verificado con líneas reales del log o capturas del juego:

- Balizas del Ocra como daño indirecto y Hemofilia del Sram en el turno anterior (pruebas `ocra_beacon_hits_are_indirect` y `hemofilia_after_the_turn_goes_to_the_sram_previous_turn`).
- Estados con nivel, fin de estados y activaciones de pasivas (`tracks_states_and_passive_activations`).
- Lectura de la tarjeta del enemigo sobre capturas reales: Saco de Papas (todos los valores) y Bulbambú nivel 153 (todo menos PA; se añadió la recuperación de «6/6» leído como «616»).
- Reanudar un combate abierto al iniciar (`finds_the_start_of_a_fight_still_in_progress`).
- HUD oculto fuera de Wakfu: la causa era un canal de Discord y la terminal con «Wakfu» en el título.

Pendiente de probar en juego:

- Lectura automática con clic derecho durante un combate real y con otras resoluciones o escalas de interfaz.
- Reanudación al abrir Elioscope a mitad de combate.
- Iconos aprendidos de estados tras varios combates.
- Copia de la imagen del recap al portapapeles desde la aplicación instalada.

Límites conocidos: el log no incluye el sexo del personaje, el nivel de los monstruos ni el coste en PA de los hechizos. El enlace estado-icono completo y los datos de la enciclopedia están en `bdata`, que se decidió no descifrar por ahora.
