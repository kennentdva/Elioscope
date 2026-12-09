<p align="center">
  <img src="branding/png/elioscope-app-icon-256.png" alt="" width="96">
</p>

<h1 align="center">Elioscope</h1>

<p align="center">Constructor de sets, estadísticas de combate y diario para Wakfu.</p>

<p align="center">
  <strong><a href="https://github.com/kennentdva/Elioscope/releases/latest/download/Elioscope-Windows-x64-setup.exe">↓ Descargar para Windows x64</a></strong>
  &nbsp;·&nbsp;
  <a href="docs/como-funciona.md">Guía para streamers</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/kennentdva/Elioscope/releases/latest">Ver la última versión</a>
</p>

> [!NOTE]
> **Proyecto comunitario independiente, sin aval público de Ankama.** El HUD es una ventana aparte y el contador lee el registro local de Wakfu. La guía explica cuándo se captura la ventana, qué datos se comparten y cómo consultar a Ankama. [Cómo funciona y qué reglas se aplican](docs/como-funciona.md) · [Mensaje de revisión para Ankama](docs/mensaje-ankama.md)

**Juego limpio.** Elioscope no lee ni escribe la memoria de Wakfu, no inyecta código, no toca la red del juego y no envía teclas ni clics. Solo lee los archivos de registro que Wakfu escribe en tu disco y capturas de lo que ya ves en pantalla. Nuestro objetivo es ayudar a quien empieza, vuelve o anda perdido a aprovechar su tiempo en Wakfu.

## Empieza aquí

| Si quieres… | Abre… |
| --- | --- |
| **Probar Elioscope con Wakfu cerrado** | Constructor para armar un set u Oficios para calcular una receta. [Instalación y primer uso](#instalar-y-primer-uso) |
| **Ver qué pasaría en un directo** | Los controles de visibilidad del HUD y la fuente opcional de OBS. [Primera prueba o directo](docs/como-funciona.md#controles-para-una-primera-prueba-o-un-directo) |
| **Comprobar qué lee o envía la app** | El detalle por función con enlaces al código. [Datos y conexiones](docs/como-funciona.md#qué-guarda-y-cuándo-usa-internet) |

## Guía rápida

[Combate y HUD](#combate-y-hud) · [Constructor](#constructor) · [Oficios, Libro y Diario](#oficios-libro-y-diario) · [Solución de problemas](#si-algo-no-va) · [Desarrollo](#desarrollo)

## Qué hace

| Módulo | Qué puedes hacer |
| --- | --- |
| **Combate y HUD** | Ver daño por turno, curas y otros eventos del registro, y revisar el resumen al terminar. |
| **Constructor** | Comparar piezas de Wakfu y armar un set según tu clase, nivel y objetivo. |
| **Oficios** | Calcular materiales a partir de tu inventario y planificar cómo subir cada oficio. |
| **Libro** | Registrar compras, ventas y gasto real por conjunto. |
| **Diario** | Revisar salidas de mazmorra, retos, botín y progreso. |

## Instalar y primer uso

1. Descarga y ejecuta el [instalador para Windows x64](https://github.com/kennentdva/Elioscope/releases/latest/download/Elioscope-Windows-x64-setup.exe).
2. Abre **Elioscope** desde el menú Inicio y pulsa el orbe. Puedes probar el Constructor y Oficios con Wakfu cerrado.
3. Para probar el HUD, abre Wakfu desde Steam o Ankama Launcher. Si la detección automática no encuentra el registro correcto, entra a **Combate → Ubicación del registro** y elige la carpeta.
4. Durante una partida, **Combate** indica si están llegando eventos. Los controles del HUD y de OBS están en **Combate → HUD / OBS / Iconos**.

**Actualizaciones.** El punto dorado del orbe indica una versión disponible. Las notas y el instalador están en [Publicaciones](https://github.com/kennentdva/Elioscope/releases).

## El orbe

<img src="docs/img/orbe.png" alt="El orbe abierto con sus seis secciones" width="260" align="right">

Elioscope vive en una bolita que puedes dejar en cualquier rincón de la pantalla.

- **Clic:** abre las secciones en círculo: Combate, Constructor, Catálogo, Oficios, Libro y Diario.
- **Arrastrar:** la mueve. La próxima vez aparece en el mismo sitio.
- **Aro verde que late:** hay un combate en curso.
- **Punto dorado:** hay una actualización.

El orbe de la esquina del panel lo vuelve a recoger.

<br clear="right">

## Combate y HUD

El HUD es una ventana separada. Su zona informativa deja pasar los clics al juego. Por defecto se muestra con Wakfu delante y se oculta fuera de combate.

- **Contador:** daño del turno o del combate. Debajo: **Dir** (hechizos), **Ind** (sangrados, venenos, glifos, balizas, pasivas) y **Ant.** (turno anterior).
- **Tarjeta del enemigo:** haz clic derecho sobre un enemigo en Wakfu y Elioscope la lee sola: nivel, PdV, PA/PM, resistencias, su elemento más débil y cuáles de tus hechizos son de ese elemento. La vida baja con el daño de tu equipo; los valores estimados llevan «≈».
- **Estados y pasivas:** iconos con su nivel (Afiladura 140…). Si uno termina, sale tachado unos segundos.
- **Características:** reparte los puntos como en la ventana del juego. Pasa el ratón por una línea para ver qué hace. El **Código de características** es el mismo de Wakfu: cópialo desde el juego y pégalo aquí, o al revés. Si el código es de otro nivel, se aplica lo que cabe y se avisa del resto.
- **Hechizos:** los últimos lanzados. Al pasar el ratón aparece su ficha.
- **Lista:** daño de aliados, enemigos o todos.

**Moverlo:** arrastra el asa **⋮⋮** de su barra superior. **Tamaño:** arrastra la esquina inferior derecha; doble clic en ella vuelve al tamaño automático. Letra (80–180 %) e iconos (80–200 %) se ajustan en **Combate → HUD / OBS / Iconos**.

La barra del HUD cambia entre **Turno / Combate**, **Aliados / Enemigos / Todos**, la vista **Simple / Cómoda / Completa** y el diseño **Compacto / Clásico**. **▣** lee la tarjeta a mano y **☰** abre el Recap.

> El registro de Wakfu no anota cuándo empieza un turno. El HUD cambia de personaje cuando este lanza su primer hechizo; mientras tanto muestra **Últ. turno**. El daño indirecto que cae al inicio del turno enemigo se suma al aliado que lo causó.

Si juegas en un solo monitor, usa **Combate → HUD compacto · 1 pantalla**. El panel principal se recupera desde la bandeja de Windows.

### Recap

- **Valor de cada hechizo:** directo más indirecto, y su media la 1.ª, 2.ª y 3.ª vez que lo lanzas en un turno, para ver combos que crecen.
- **Pasivas y efectos:** cuántas veces se activaron y cuánto daño hicieron.
- **Sesión** y **Contra este grupo:** totales desde que abriste Elioscope y tu mejor marca contra los mismos monstruos.
- **Imagen:** un resumen del combate listo para pegar en Discord. Se crea en tu PC.

## Constructor

![Constructor: equipamiento, lista de piezas y la ficha del personaje con la vista previa de una pieza](docs/img/constructor.png)

- **Builds:** el Constructor abre con tu lista de builds, como en Wakfu. Elige una o pulsa **+ Nuevo**: pide nivel, clase (con buscador) y rol, y abre el Armador ya configurado con esa plantilla. Cada build guarda su equipo, características, hechizos y encantamientos.
- **Equipo:** pulsa una ranura, busca una pieza y abre su ficha para comparar. **Equipar** aplica el cambio. Si afecta otra ranura, puedes confirmar o cancelar antes de guardar. La chincheta conserva una pieza para el armador automático.
- **Ficha:** PdV, PA, PM y PW, dominios, resistencias, **Dominio total** (con «De dónde sale»: elemento, melé, distancia, crítico, espalda y berserker) y vida efectiva (daño bruto que aguantas con tu resistencia más baja y la anticipación). Pasa el ratón por una estadística para ver su origen o por una pieza para comparar el cambio.
- **Cómo se obtiene:** la ficha de la pieza muestra su receta (oficio, nivel y materiales) con **Planificar en Oficios**. Si no se fabrica, es botín, misión o tienda. Cuando una pieza de tus builds te cae en combate, Elioscope la suma a tus copias al leer el log.
- **Filtros:** nivel, «Mi franja», tipo (armas a 1 o 2 manos y segunda mano agrupadas: daga, escudo…), rareza, estadística, existencias y **Sin dominio de** para ocultar dominios que no quieres. Ordena por nivel, nombre o de mayor a menor en cualquier estadística.
- **Hechizos:** como la ventana del juego: activos, pasivos y la biblioteca dividida en elementales, neutros, pasivos y pasivos comunes, con la descripción del juego. Los pasivos que cambian la ficha de forma fija (Sangre tatuada, Virilidad…) se suman a la ficha al ponerlos en la baraja; la Belíade no ve los pasivos comunes. **Código de baraja** copia y pega la baraja con Wakfu. «Cuánto pega con esta build» calcula el golpe normal y crítico contra 0–80 % de resistencia a partir del daño base que indicas (se recuerda por hechizo).
- **Resumen:** compara dos conjuntos guardados y copia o importa el código `e1.`. Comparte clase, roles, nivel, equipo, características, elementos, fijaciones, mazo de hechizos, engarces y sublimaciones. El código omite precios y datos personales.
- **Enviar faltantes a Oficios:** desde tu set o una propuesta, abre la lista de piezas que faltan según tu inventario. Elige una con receta para calcular sus materiales.

### Armar set desde cero

- Cuatro tarjetas a la vista: **Qué buscas**, **Objetivos de la ficha** (con «Lo que busca la gente» de tu clase y rol, interpolado a tu nivel), **Contar con** y **Ajustes**.
- **Engarces → Los mejores:** en cada pieza la runa que el juego duplica allí y tu build quiere (melé o distancia, curas o vida para tanques, luego tus dominios extra); en el resto, la resistencia duplicada repartida entre los cuatro elementos.
- **Fijar / Descartar** en cada pieza propuesta: la fijada sale en todos los sets; la descartada no vuelve a salir. La lista está en Ajustes.
- **Piezas hasta N niveles por debajo:** 0 por defecto = solo tu tramo de equipo (170 para un nivel 175).

![Armar set: clase, rol y elementos, y tres propuestas con sus estadísticas](docs/img/armar-set.png)

Elige **clase, rol y elementos** y pulsa **Armar set**. Si hay builds de la clase, la plantilla usa sus valores de referencia. Belíade parte de una plantilla genérica ajustable. Salen tres propuestas:

- **Prioridad:** lo máximo en tu primer objetivo.
- **Equilibrado:** reparte entre objetivos.
- **Alternativa:** otro set parecido con otras piezas.

Cada propuesta indica las piezas que faltan y el coste de las que tienen precio. **Equipar este set** lo pone en el Constructor (con **Deshacer**) y **Guardar como conjunto nuevo** lo guarda aparte. El formulario va en tres tarjetas: **Qué buscas** (clase, rol, elementos, melé o distancia, dominios extra), **Objetivos de la ficha** (PA, PM, alcance, PW, crítico y resistencia) y **Contar con** (tus características, tus engarces actuales o estimados, y el presupuesto). En **Ajustes avanzados** quedan la rareza, el orden de prioridades y limitar la búsqueda a tu inventario. Si cambias una condición, vuelve a armar el set para aplicar una propuesta actualizada.

### Modo lector

Actívalo con el botón del lector en la barra superior (también está en **Hechizos** y en **Equipo › Leído del juego**). Viene apagado. En Wakfu, deja el ratón quieto sobre un hechizo o una pieza:

- Elioscope lee el recuadro que muestra el juego con el OCR de Windows. Las piezas se guardan con sus engarces y su nivel de esquirla.
- El orbe muestra **✓** si reconoció lo leído y **?** si vio un recuadro de objeto que no reconoce. Lo que no reconoce queda en **Leído del juego** para revisarlo.
- **Equipar todo** pone de una vez en tu build las piezas leídas.

**Leer mis piezas desde Wakfu:** con el equipamiento (**O**) abierto en el juego, Elioscope reconoce las piezas de tu lista «Equipables» por su icono y las apunta como tuyas.

## Oficios, Libro y Diario

![Oficios: niveles, ruta más cómoda para subir Joyero](docs/img/oficios.png)

- **Oficios:** apunta tus niveles y tu stock. **Aprovechar mi stock** dice qué puedes fabricar ya y qué te falta por poco; **Ruta más cómoda** propone recetas por tramos de nivel; **Plan paso a paso** calcula el árbol de materiales.
- **Libro:** compras y ventas en kamas, gasto por conjunto y lo que ganas en el mercadillo.
- **Guía (¿Qué hago ahora?):** con tu build, tu inventario y tu diario te dice qué hacer a continuación (equipo que falta o se quedó atrás, puntos sin repartir, baraja, próximo tramo de equipo, recetas que dan kamas) y te lleva al sitio con un botón.
- **Sesión de farmeo:** kamas y XP por hora, tiempo hasta el siguiente nivel de personaje y oficio, y lo recolectado; opcionalmente en el HUD fuera de combate.
- **Diario:** cada combate terminado, agrupado por salida de mazmorra. Reconoce la mazmorra por el cofre del jefe y, cuando ya no hay cofre (límite por cuenta), por sus monstruos; también lee la torre de mazmorra y la estasis de una captura de la ventana. **Historial** dibuja tu daño por turno o por combate y lo compara con tus combates anteriores. Guarda tiempos, victorias, retos (y en qué turno se falló), XP con la tabla de niveles 1–230, botín del grupo, objetos rotos con su Polvo y Esquirlas, y la Devoción ganada. El detalle ocupa 2–5 KB por combate y **Borrar historial** lo limpia por periodo.

## Privacidad

Los registros de Wakfu y las capturas usadas por el OCR se procesan en tu PC. La app usa internet para consultar actualizaciones, cargar iconos y leer estadísticas agregadas de Comunidad. El envío de aportes comunitarios está desactivado por defecto. [Qué guarda y cuándo usa internet](docs/como-funciona.md#qué-guarda-y-cuándo-usa-internet)

## Si algo no va

El indicador de **Combate** y una nota en el HUD dicen qué está pasando:

| Estado | Qué ocurre | Qué hacer |
| --- | --- | --- |
| **Buscando Wakfu** | No hay registros de Wakfu en las carpetas conocidas. | Abre Wakfu y entra con tu personaje. |
| **Registro sin datos nuevos** | Hay un registro, pero no recibe líneas desde que abriste Elioscope. | Nada: sigue buscando la carpeta correcta. |
| **Llegan líneas · sin combate** | Wakfu escribe, pero no hay combate. | Entra en un combate. |
| **Recibiendo combate** | El contador suma los golpes. | Nada. |
| **Error de lectura** | Windows no deja leer el archivo. | Reinicia Wakfu o elige la carpeta a mano. |

**Sigue en cero después de un golpe:** Elioscope repite una búsqueda amplia cada 2 minutos. Si no la encuentra, pulsa **Combate → Ubicación del registro → Copiar diagnóstico** y envíalo en una [incidencia](https://github.com/kennentdva/Elioscope/issues). El diagnóstico no lleva nombres, rutas ni chat. También puedes pegar la carpeta en **Usar esta ubicación**.

**El HUD no se mueve:** arrástralo desde el asa **⋮⋮** de la barra superior, durante un combate (fuera de combate se oculta).

## Sistemas compatibles

| Sistema | Estado |
| --- | --- |
| **Windows x64** | Instalador por usuario, con lector de registros y OCR de Windows. |
| **macOS** | Pendiente: acceso al registro y OCR. |
| **Linux** | Pendiente: acceso al registro y OCR. |

## Desarrollo

Elioscope es una app [Tauri](https://tauri.app) con interfaz en Next.js y un motor en Rust compilado a WebAssembly (catálogo, armador de sets y libro de mercado).

```sh
pnpm install
pnpm test                      # tests de la web y del motor
cargo test --workspace         # tests de Rust
pnpm --filter @elioscope/web dev
```

Las pruebas de navegador usan la exportación estática y un perfil aislado. Ejecuta estos comandos desde la raíz con el WASM ya compilado.

```powershell
npm install --prefix .elioscope/browser-tools --no-save --ignore-scripts playwright-core@1.60.0
node .elioscope/browser-tools/node_modules/playwright-core/cli.js install chromium
pnpm --filter @elioscope/web build
pnpm test:browser
```

La suite admite `ELIOSCOPE_PLAYWRIGHT_MODULE` y `ELIOSCOPE_CHROMIUM` para reutilizar herramientas instaladas localmente.

La arquitectura, los formatos del registro y cómo publicar una versión están en la [documentación técnica](CORE.md). Las reglas para cualquier persona o IA que toque el código están en [AGENTS.md](AGENTS.md), los cambios de cada versión en [CHANGELOG.md](CHANGELOG.md) y cómo avisar de un fallo de seguridad en [SECURITY.md](SECURITY.md).

## Créditos

- El lector de combate adapta código de [TakTik](https://github.com/Utruna/TakTik) (MIT, © Utruna). Detalle en [avisos de terceros](THIRD_PARTY_NOTICES.md).
- Datos de objetos y recetas del CDN público de Ankama. Iconos del juego vía [wakassets](https://github.com/Vertylo/wakassets).
- Wakfu y sus recursos pertenecen a [Ankama](https://www.ankama.com). Elioscope es un proyecto comunitario independiente.
