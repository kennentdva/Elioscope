<div align="center">

<img src="branding/png/elioscope-app-icon-256.png" alt="Elioscope" width="112">

# Elioscope

**El compañero de escritorio para Wakfu.** Daño en vivo sobre el juego, sets armados en segundos,
rutas de oficio y el diario de tus mazmorras. Todo en tu PC.

[![Última versión](https://img.shields.io/github/v/release/kennentdva/Elioscope?label=versi%C3%B3n&color=e0a83a)](https://github.com/kennentdva/Elioscope/releases/latest)
[![Descargas](https://img.shields.io/github/downloads/kennentdva/Elioscope/total?label=descargas&color=43d1c1)](https://github.com/kennentdva/Elioscope/releases)
[![Wakfu](https://img.shields.io/badge/Wakfu-1.94-7c4dff)](https://www.wakfu.com)
[![Windows](https://img.shields.io/badge/Windows-x64-0078d4?logo=windows&logoColor=white)](#sistemas-compatibles)

### [↓ Descargar para Windows](https://github.com/kennentdva/Elioscope/releases/latest/download/Elioscope-Windows-x64-setup.exe)

<sub>Herramienta comunitaria no oficial. No está afiliada a Ankama.</sub>

</div>

---

## Contenido

- [Qué hace](#qué-hace)
- [Instalar y primer uso](#instalar-y-primer-uso)
- [El orbe](#el-orbe)
- [Combate y HUD](#combate-y-hud)
- [Constructor](#constructor)
- [Oficios, Libro y Diario](#oficios-libro-y-diario)
- [Privacidad](#privacidad)
- [Si algo no va](#si-algo-no-va)
- [Sistemas compatibles](#sistemas-compatibles)
- [Desarrollo](#desarrollo)

## Qué hace

| | |
| --- | --- |
| **HUD de combate** | Daño de tu equipo por turno o por combate, hechizos lanzados, estados y la tarjeta del enemigo, encima de Wakfu. |
| **Recap** | Cada combate desglosado: daño directo e indirecto, curas, armadura, pasivas y comparación con peleas anteriores contra el mismo grupo. |
| **Constructor** | La ficha completa del personaje como en el juego, y un armador que busca el mejor set entre ~8.000 piezas para tu clase, rol y nivel. |
| **Oficios** | Qué puedes fabricar ya con tu stock y la ruta más cómoda para subir cada oficio. |
| **Libro** | Compras, ventas y gasto por conjunto, en kamas. |
| **Diario** | Tus salidas de mazmorra: tiempos, victorias, retos, botín, XP y objetos rotos. |

Elioscope **no toca el juego**: solo lee los registros que Wakfu escribe en tu PC y, para la tarjeta del enemigo y el Diario, hace una captura de la ventana.

## Instalar y primer uso

1. Descarga **[Elioscope-Windows-x64-setup.exe](https://github.com/kennentdva/Elioscope/releases/latest/download/Elioscope-Windows-x64-setup.exe)** y ejecútalo.
2. Abre **Elioscope** desde el menú Inicio. Aparece como una bolita flotante.
3. Abre Wakfu, en cualquier orden, desde Steam o desde Ankama Launcher. No hace falta configurar nada: Elioscope encuentra sola la carpeta de registros.
4. Entra en un combate. El HUD aparece sobre el juego en cuanto alguien golpea.

**Actualizaciones:** cuando hay versión nueva, el orbe muestra un punto dorado. Pulsa **Buscar actualizaciones → Actualizar y reiniciar**. Las notas de cada versión están en [Publicaciones](https://github.com/kennentdva/Elioscope/releases).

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

El HUD es una ventana transparente encima de Wakfu que deja pasar los clics al juego. Solo se muestra cuando Wakfu está delante y se oculta fuera de combate.

- **Contador:** daño del turno o del combate. Debajo: **Dir** (hechizos), **Ind** (sangrados, venenos, glifos, balizas, pasivas) y **Ant.** (turno anterior).
- **Tarjeta del enemigo:** haz clic derecho sobre un enemigo en Wakfu y Elioscope la lee sola: nivel, PdV, PA/PM, resistencias, su elemento más débil y cuáles de tus hechizos son de ese elemento. La vida baja con el daño de tu equipo; los valores estimados llevan «≈».
- **Estados y pasivas:** iconos con su nivel (Afiladura 140…). Si uno termina, sale tachado unos segundos.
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

- **Equipamiento:** pulsa una ranura, busca la pieza y pulsa **Equipar**. Lo que no puede ir junto (un arma a dos manos y un escudo, dos épicas, el mismo anillo dos veces) sale solo, como en el juego. **Desequipar** la quita.
- **Ficha:** PdV, PA, PM y PW, dominio y resistencia de cada elemento con su %, combate y dominios secundarios. Pasa el ratón por una pieza y cada valor muestra cuánto cambia.
- **Filtros:** nivel, «Mi franja», rareza y qué estadística aporta.

### Armar set desde cero

![Armar set: clase, rol y elementos, y tres propuestas con sus estadísticas](docs/img/armar-set.png)

Elige **clase, rol y elementos** y pulsa **Armar set**. La plantilla usa la media de builds reales de tu clase a ese nivel. Salen tres propuestas:

- **Prioridad:** lo máximo en tu primer objetivo.
- **Equilibrado:** reparte entre objetivos.
- **Alternativa:** otro set parecido con otras piezas.

Cada propuesta dice qué tienes que comprar y cuánto cuesta, si conoces el precio. **Equipar este set** lo pone en el Constructor (con **Deshacer**) y **Guardar como conjunto nuevo** lo guarda aparte. En **Ajustes avanzados** están los mínimos (PA, PM, crítico, resistencia), tus características, engarces y sublimaciones, el orden de prioridades, el presupuesto y «Solo piezas que tengo».

**Leer mis piezas desde Wakfu:** con el equipamiento (**O**) abierto en el juego, Elioscope reconoce las piezas de tu lista «Equipables» por su icono y las apunta como tuyas.

## Oficios, Libro y Diario

![Oficios: niveles, ruta más cómoda para subir Joyero](docs/img/oficios.png)

- **Oficios:** apunta tus niveles y tu stock. **Aprovechar mi stock** dice qué puedes fabricar ya y qué te falta por poco; **Ruta más cómoda** propone recetas por tramos de nivel; **Plan paso a paso** calcula el árbol de materiales.
- **Libro:** compras y ventas en kamas, gasto por conjunto y lo que ganas en el mercadillo.
- **Diario:** cada combate terminado, agrupado por salida de mazmorra. Lee la torre de mazmorra y la estasis de una captura de la ventana. Guarda tiempos, victorias, retos (y en qué turno se falló), XP con la tabla de niveles 1–230, botín del grupo, objetos rotos con su Polvo y Esquirlas, y la Devoción ganada. El detalle ocupa 2–5 KB por combate y **Borrar historial** lo limpia por periodo.

## Privacidad

- Todo se guarda **en tu PC**. No hay cuenta ni servidor propio.
- Elioscope lee los registros de Wakfu y, cuando hace falta, captura la ventana del juego. No envía tus registros a ningún sitio.
- **Comunidad** (opcional, apagado por defecto): si lo activas, comparte de forma anónima la clase, roles, nivel y piezas de tus conjuntos, y de los combates en grupo las clases, el % de daño y curación, el resultado y la mazmorra. Nunca nombres, cuenta ni chat. **Ver lo que se enviará** enseña las líneas exactas antes de mandarlas.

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

La arquitectura, los formatos del registro y cómo publicar una versión están en la [documentación técnica](CORE.md).

## Créditos

- El lector de combate adapta código de [TakTik](https://github.com/Utruna/TakTik) (MIT, © Utruna). Detalle en [avisos de terceros](THIRD_PARTY_NOTICES.md).
- Datos de objetos y recetas del CDN público de Ankama. Iconos del juego vía [wakassets](https://github.com/Vertylo/wakassets).
- Wakfu y sus recursos pertenecen a [Ankama](https://www.ankama.com). Elioscope es un proyecto comunitario independiente.
