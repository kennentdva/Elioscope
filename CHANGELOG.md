# Cambios

Las notas de cada versión anterior están en [Publicaciones](https://github.com/kennentdva/Elioscope/releases).

## 0.1.36

- **La guía de mazmorras ya no se abre sola** al entrar en combate. Se abre con el botón de la guía del HUD o desde Guía › Mazmorras.

## 0.1.35

- **Iconos en la web:** cada oficio con la imagen de lo que recolecta o fabrica (en vez de la misma medalla de bronce) y cada clase con su cara a color (en vez del emblema gris). La app de escritorio sigue usando los de tu instalación.
- **Guía de mazmorras:** solo se abre sola cuando la insignia de la mazmorra se lee en pantalla (antes se abría por cualquier monstruo parecido, también fuera de mazmorras, y a veces con la mazmorra equivocada). Si la abrió Elioscope, se cierra sola 90 s después del combate; si la cierras tú, no vuelve a abrirse en esa mazmorra.
- **Resistencia en N elementos:** el filtro y el orden por resistencia cuentan el total de los 4 elementos, así «+50 en 3 elementos» (150) va por delante de «+50 en 1 elemento» (50).

## 0.1.34

- **Reto del combate en grande:** al empezar un combate, Elioscope lee el reto de la pantalla (solo una captura, nada se envía a Wakfu) y el HUD lo muestra en grande unos 3 s con lo que hay que hacer; después queda en una línea. Se puede apagar en Combate › Ajustes.
- **Deshacer y rehacer la build** con Ctrl+Z y Ctrl+Y o con los botones junto a «‹ Builds».
- **Notas por build** en el Resumen.
- **Exportar la build como imagen** para pegarla en Discord.
- **Cifras en cada pieza:** dominio ofensivo y resistencia elemental total en la lista del Constructor.
- **Qué me falta para varias builds:** las piezas de las builds que elijas, juntas, agrupadas por cómo conseguirlas.
- **Logros en español** con el juego instalado.
- **Mi turno** rellena el daño base con el modo lector y propone las veces de cada hechizo según tus combates.
- **Filtros del Constructor por build** (orden, suma de dominios, stats y tipo de pieza).
- **Arreglo:** el HUD ya no muestra una barra verde vacía encima (el aviso del lector oculto seguía visible).

## 0.1.33

- **Pegar lista de piezas:** el Constructor reconoce nombres de piezas copiados de Zenith o de cualquier web y crea la build con ellas.
- **Mi turno (Baraja):** daño esperado de un turno completo con tu build, sus PA y cuántos te faltan.
- **Guía › Logros:** los logros del juego desde la wiki, por grupos, con buscador y marcas de «hecho» por personaje.
- **Sublimación en ofertas:** aviso cuando una oferta del Mercadillo ya trae sublimación y tu build lleva una en esa pieza.
- **Modo de emergencia en Combate:** si Wakfu deja de escribir `wakfu.log`, los aliados de tus combates anteriores se siguen reconociendo.
- **Se recuerdan filtros y vistas** de Oficios, Diario, Guía, Engarces y buscadores al cambiar de pestaña y al cerrar la app; las propuestas del Armador se conservan mientras está abierta.
- **Rendimiento:** con el panel recogido en el orbe, ya no se repinta en cada golpe del combate.
- **Animaciones:** entradas suaves en vistas del Constructor, Oficios y propuestas del Armador, en un solo bloque.

## 0.1.32

- **El panel ya no olvida lo que tenías puesto:** al recogerlo en el orbe, con Alt+Tab o desde la bandeja, se conservan filtros, selecciones, búsquedas y texto a medio escribir.
- **Cuenta en la nube más fiable:** se guardan todos los cambios (puntos, PA/PM, Libro, Diario…), dos equipos ya no se pisan la copia sin avisar y un fallo de conexión no reintenta sin parar.
- **Builds y personajes:** abrir una build de «Otras builds» ya no le asigna el personaje de la build anterior.
- **Precios compartidos:** se leen todos aunque el servidor tenga más de 1000 piezas, y un precio visto por una sola instalación no sustituye a tu escaneo del último día.

## 0.1.31

- **Elioscope Web abre directo en Constructor:** oculta la pestaña *Combate* en modo Web (barra limpia: Constructor · Catálogo · Oficios · Guía) y redirige automáticamente a Constructor si había una pestaña solo de escritorio guardada.
- **Sin calculadora manual de daño/EHP:** eliminada de Combate tanto en Web como en Escritorio para dejar Combate centrado en el registro en vivo, HUD, gráfico, interpretación y combos.
- **Regla de verificación post-despliegue (`AGENTS.md` §6):** obligatorio comprobar GitHub Actions tras cada etiqueta `vX.Y.Z` para confirmar que la actualización quedó activa.

## 0.1.30

- **Corrección en Armador («Equipar este set»):** corregido el cálculo de `stale` al incluir *Engarce/pieza (K)*, que dejaba deshabilitado el botón *Equipar este set* tras generar propuestas y bloqueaba la publicación de escritorio `v0.1.28`–`v0.1.29`. Incluye todas las novedades de `v0.1.28` y `v0.1.29` (Encantamientos en columnas estilo Zenith, coste de engarces en Armador, precios compartidos por servidor, enlace directo `#build=...`, Lista de compra, Comparador lado a lado e interfaz compacta).

## 0.1.29

- **Precios compartidos por servidor activados (`MARKET_SHARING_READY`):** conectada la tabla `market_reports` / `market_latest` (mediana por instalación actualizada cada 10 min) junto con cuentas en la nube (`user_workspaces`) en Supabase.
- **Compartir builds por enlace directo (`#build=...`):** botón *Copiar enlace* en Resumen para abrir una build directamente en Elioscope Web con un clic.
- **Lista de compra de la build y Comparador lado a lado:** resumen de piezas faltantes con total en kamas, esquirlas del set, botón *Ya la tengo* y *Copiar lista*; tabla comparativa rápida entre 2 builds con iconos Wakfu y deltas de PA/PM/Alcance/PW/Dominio/Crítico/Resistencia/EHP/Kamas.
- **Interfaz más compacta y densa:** recuperados ~85 px de altura útil en el Constructor, filas de Equipo más densas (~10 piezas visibles sin scroll), filtros compactos que mantienen visible la lista, Resumen en 2 columnas sin texto de relleno y objetivos del Armador colapsables al ver propuestas.

## 0.1.28

- **Encantamientos en columnas (estilo Zenith):** nueva vista **Columnas (todo el set)** en Encantamientos para editar a la vez todas las ranuras engarzables del conjunto, viendo sus iconos `×2`, ganancia en directo, sublimación activa y total de esquirlas.
- **Coste de engarces dentro del Armador:** campo opcional *Engarce/pieza (K)* junto al presupuesto para que el optimizador sume el coste de preparar ranuras solo a las piezas nuevas engarzables y muestre el desglose en cada propuesta.
- **Nombres en 2 líneas en el escaneo del mercado:** normaliza guiones/semirrayas (`–`, `—`, `-`) y mejora el agrupado vertical para reconocer nombres largos como *«Archiemblema – Patkilla el Caballero»*.

## 0.1.27

- **Sublimaciones recomendadas por clase y rol:** en Encantamientos se muestran automáticamente las sublimaciones recomendadas (pergaminos normales, épicas y reliquias) para cualquiera de las 19 clases de Wakfu y su rol activo, con el motivo en español, patrón de colores, tooltip y botón de 1 clic *Aplicar* / *Adaptar*.

## 0.1.26

- **Precio rápido directo en cada fila de Equipo:** cajita `K` inline junto a *Equipar* para anotar el precio en kamas sin abrir la ficha ni ir al Catálogo (guarda con `Enter` o al salir, y se integra al instante con *Máx. kamas* y *Más baratas*).
- **Fecha y hora de cada precio manual:** se guarda cuándo escribiste el precio (`craftPriceDates`), gana siempre el precio más reciente (tu anotación o un escaneo nuevo) y se muestra junto al precio (`hoy 20:12`, `ayer …`, `hace X d`).

## 0.1.25

- **Armas a 2 manos reflejadas en las 2 ranuras:** al equipar un arma a 2 manos, la ranura de **Segunda mano** muestra automáticamente el mismo arma atenuada con etiqueta `2M` (como en Wakfu) para dejar claro que está ocupada y no buscar escudo o daga por error.
- **Engarces dobles (`×2`) en cada pieza:** al inspeccionar o pasar el ratón por cualquier pieza engarzable (Casco, Cinturón, Coraza, Botas, Anillo, etc.) se muestra qué estadísticas dan valor **×2** en esa ranura, con el rombo de color de su ranura (Rojo, Verde, Azul) y el icono de Wakfu.
- **Filtro de Tipo más limpio:** las armas principales se agrupan en **Arma a 1 mano** y **Arma a 2 manos** (sin listar Hacha, Bastón, Pala, etc.), conservando **Daga** y **Escudo** en Segunda mano y ocultando el selector cuando la ranura solo tiene un tipo.
- **Nuevos atajos en filtros de Equipo:** chips de 1 clic para **PA, PM, Alcance, Crítico y Resistencia**, filtro **En mercado** + tope **Máx. kamas**, chip **Sin reliquia/épico repetido** cuando ya llevas uno en otra ranura, y botón **Según mi build** en *Sumar y ordenar*.

## 0.1.24

- **Ordenar por «Más dominio acumulado»:** nueva opción en los filtros de Equipo (y acceso rápido en un clic) que ordena todas las piezas de mayor a menor según su suma total de dominios ofensivos, mostrando la chapa `Σ` en cada fila.
- **Lavado visual Wakfu en los filtros de Equipo:** panel de filtros rediseñado en bloques compactos con iconos oficiales de Wakfu en Nivel, Estadística (icono dinámico según la estadística elegida), Tipo, Ordenar, *Sumar y ordenar*, *Sin dominio de* y *Rareza*, además de accesos rápidos para *Más dominio* y *Solo mi stock*.

## 0.1.23

- **Corrección de hidratación en filtros persistentes:** evita el error de hidratación de React (`#418`) al recargar la página con filtros o pestañas guardadas en `localStorage`, desbloqueando la publicación de las novedades de `0.1.21`–`0.1.22` (cuenta en la nube, suma combinada y dominio total por pieza, tooltips de sublimaciones, pantalla completa y persistencia de filtros/precios).

## 0.1.22

- **Tooltips de sublimaciones:** al pasar el ratón por cualquier sublimación en Encantamientos se muestra su tarjeta flotante con patrón de colores, nivel, acumulación máxima y efecto oficial en español (leído al vuelo de tu instalación de Wakfu en escritorio).
- **Dominio total en cada pieza:** las piezas con 2 o más dominios muestran su suma total dorada al pie de las estadísticas (ej. `Dominio total: +153 (65 elem. + 88 melé)`).
- **Sin engarces en ranuras que no los admiten:** mascota, montura, emblema y accesorio ya no aparecen como engarzables ni muestran botón *Engarces*.

## 0.1.21

- **Cuenta sencilla opcional y sincronización en la nube:** botón *Cuenta* en la barra superior para crear cuenta o iniciar sesión (Supabase Auth + `user_workspaces` con RLS estricto), con auto-guardado y resolución segura de conflictos si hay datos en el navegador y en la nube.
- **Suma combinada de dominios y comparativa automática en Equipo:** nuevos chips *«Sumar y ordenar»* (ej. Elemental + Melé = 200 de mayor a menor con chapa `Σ`), y veredicto automático *«¿Vale la pena?»* con deltas de dominio combinado, PA/PM/Alcance/PW, resistencia mínima y EHP al inspeccionar cualquier pieza.
- **Botón de Pantalla completa:** disponible tanto en navegador como en escritorio (sale automáticamente al recoger en el orbe).
- **Filtros y precios manuales persistentes en toda la app:** los filtros, búsquedas y la pestaña activa ya no se pierden al cambiar de módulo ni al cerrar; los precios escritos a mano en Equipo, Catálogo o Armador se guardan y se comparten al instante en toda la aplicación.

## 0.1.20

- **Combate más compacto, gráfico por turno e interpretación automática:** nuevo layout minimalista en 2 columnas (luchadores a la izquierda, objetivos golpeados y botín a la derecha), gráfico de daño por turno (directo vs indirecto con línea de media y turno pico) y lectura táctica automática (turno pico, hechizo clave, críticos, daño indirecto y cruce contra la debilidad de la tarjeta enemiga).
- **Traductor local del juego (ES / EN / FR) y descripciones de Misiones:** en escritorio, nuevo capítulo en Guía que cruza al vuelo los archivos `i18n` instalados del jugador (objetos, hechizos, estados, monstruos, misiones y zonas) sin empaquetar textos de Ankama, además de descripciones oficiales en español bajo cada misión.
- **Barras de equilibrio elemental en la Ficha y animaciones sutiles:** barras proporcionales de dominio y resistencia elemental en la Ficha del personaje y animaciones de montaje suaves respetando «reducir movimiento».
- **Elioscope Web publicado en GitHub Pages:** versión web 100 % navegador (sin Diario, sin logs ni OCR), con calculadora de daño/EHP a ancho completo, respaldo JSON completo y pie legal comunitario (*Wakfu Data Use License*).

## 0.1.19

- **Animaciones en el HUD de combate (con interruptor):** conteo rápido en daño, curas y armadura, impacto dorado con texto flotante (`★ ¡CRÍT!`) y micro-vibración en golpes críticos, entrada elástica de iconos de hechizos (con anillo dorado en críticos), pulso dorado en el siguiente paso del combo planeado y destello en barras del equipo al subir daño. Configurable desde *Combate › Ajustes del HUD* y respeta «reducir movimiento».
- **Mecánicas de las 19 clases en el Armador:** cada clase tiene su mecánica principal, orden de roles recomendados, prioridades propias por rol y nota explicativa; el Tymador (*Maestro de la distracción*, `Ruin` / `Huidizo`) valora melé y distancia juntos.
- **Mejorar mi build con sets completos y preparación de resistencias:** genera 3–6 planes completos de 3+ piezas dentro de tu presupuesto y mínimos, muestra la tira del set completo resultante, distingue **«Cumple tal cual»** de **«Cumple tras preparar»** (con engarces mínimos de resistencia y esquirlas), y señala ofertas **«sin descubrir»** (con `?`) junto a la comparativa de precio frente a la lista en ranuras.
- **Construir a partir de piezas obligatorias y disponibilidad en mercado:** buscador *«Construir a partir de…»* para fijar piezas obligatorias (con candado `🔒` en todo el Constructor) tanto en Armar set como en Mejorar mi build, botón **«No hay en mercado»** (`🛍️`) separado de **«Descartadas en esta build»** (100 % independiente por build), y ficha flotante completa al pasar el ratón por cualquier pieza del Armador.
- **Historial de cambios de la build (`Inicio → Actual`):** guarda automáticamente la foto inicial al equipar desde el modo lector/OCR y cada cambio del Armador (más botón manual «Guardar foto»), con comparativa de ficha y piezas cambiadas y restauración en un clic en Resumen.
- **Lavado visual estilo Wakfu, iconos originales y reinicio rápido:** cabecera petrol-teal con `Bagnard` y `Poetsen One`, rejilla 2×2 más compacta en el Armador, iconos originales de Wakfu en Equipo, Armador, Catálogo, Comunidad, Combate, Diario, Farmeo y Misiones, y **clic derecho en el orbe o la bandeja → Reiniciar**.
- **Seguridad y rendimiento:** rutas absolutas para `curl.exe` y `explorer.exe` en Windows, restricción `.on_navigation` en `dungeon-guide`, límites de tamaño en ZIP/deflate, `theme.xml` y log manual, `X-Frame-Options: DENY` + límite de clientes SSE + guardia de concurrencia en OCR de ficha enemiga, `Object.hasOwn` en datos de wiki, caché `WeakMap` en previews/oficios, memoización en Catálogo/Mejorar mi build, y menos re-renders en reposo.
- **Precios compartidos por servidor (preparado, aún apagado):** el escaneo puede enviar, con un permiso propio, el precio más bajo de cada pieza al servidor del personaje activo, y la app mostrará el precio más reciente, sea tuyo o de otros jugadores. Falta revisar y aplicar `supabase/migrations/003_market_prices.sql`.
- **Precios en Equipo, la ficha y el Catálogo:** cada pieza muestra su precio de mercado. Equipo se puede ordenar por «Más baratas (mercado)». La ficha enseña cuándo se vio el precio (fecha y hora) y las ofertas con sus ranuras. El Catálogo propone el precio del mercado al verificar una pieza.
- **Ver los precios guardados:** en Escanear mercado, la lista de todas las piezas con precio, con buscador, ranuras de la oferta más barata y número de ofertas vistas.
- **Builds nuevas sin características repartidas:** elegir clase o rol en el Armador ya no reparte los puntos, y «Armar» cuenta con el reparto típico solo para buscar, sin aplicarlo. El enlace «Rellenar reparto típico» sigue ahí para quien lo quiera.
- **Equipar piezas leídas:** el Constructor muestra el recuento y la confirmación cuando termina el guardado local. Antes «Equipar todo» podía mostrar cero aunque las piezas se hubieran equipado.
- **Botas y armas en el modo lector:** recupera el cero que el OCR confundía con «C)» en los engarces y amplía la captura sobre el cursor para incluir la cabecera de las fichas altas. También lee la fila de ranuras cuando el tipo de arma comparte línea con «Niv.».
- **Siempre el precio más nuevo:** el Armador, Oficios y la Guía usan el precio más reciente de cada pieza, sea del escaneo o de tus compras. Antes una compra vieja pisaba el escaneo de hoy. El «precio medio» del juego queda como último recurso, porque el juego no lo actualiza.
- **Más piezas reconocidas en el mercado:** los nombres en dos líneas (Archiemblemas, «Hombreras de Riktus enmascarado») son una sola fila, y un nombre cortado por el OCR («Cintolgaz») se reconoce si solo una pieza de ese nivel empieza así. Al terminar se cuentan las ofertas leídas, las no reconocidas y las de rareza dudosa.
- **Pausar, seguir y terminar el escaneo:** desde Libro y desde el menú del orbe, sin abrir el panel. Se ve claramente si está «● Escaneando», «⏸ En pausa» o parado; en pausa se conserva la cuenta de páginas.
- **Escaneo con una sola pantalla:** el escaneo ya no se para al volver a Wakfu (el panel recogido lo cortaba). El orbe muestra «12/54» y ✓ o ? en cada página; al completar la lista se para solo, y al pararlo se queda todo lo leído.
- **Progreso del escaneo:** barra «12 de 54 páginas», las páginas que faltan («faltan: 2, 5–9»), aviso de «Lista completa» y la lista en vivo de lo leído (nombre, ranuras, precio y página, o por qué no se guardó).
- **Ofertas con ranuras:** el escaneo del mercado guarda las ranuras de cada oferta (color, vacía o con engarce, y si trae sublimación). «Mejorar mi build» compara las ofertas de cada pieza por precio más lo que cuesta abrir o recolorear las ranuras que te faltan (coste por ranura configurable).
- **Sublimación en las ofertas:** el pergamino aparece junto a las ranuras en el escaneo, los precios guardados y la ficha. Indica que el Mercadillo muestra una sublimación. Las ofertas con el mismo precio y los mismos engarces se conservan por separado si solo una tiene pergamino.
- **Historial de precios en Libro:** guarda los últimos 30 escaneos con páginas, filas y piezas reconocidas. Por objeto muestra compras, ventas, anuncios propios y referencias observadas por separado, con el total del lote cuando corresponde. «Leer mis objetos en venta» permite revisar y guardar anuncios individuales desde Wakfu.
- **Ficha táctica de Trópikos:** indica cómo preparar el daño y retirar la protección del jefe. Aparece en Guía › Mazmorras y en Combate cuando se confirma la insignia. La guía completa sigue disponible por separado.
- **Elementos predichos:** una pieza «de N elementos» sin marcar toma los elementos que más eliges, como hace el juego (marco discontinuo hasta que la fijas). También se eligen desde la ficha de la pieza en Equipo. Arreglado: el modo lector leía los elementos, pero se perdían al pasar a la app.
- **Elementos de cada pieza:** en Encantamientos eliges los elementos de «Dominio/Resistencia de N elementos» como en el juego, y la ficha los suma ahí en vez de adivinarlos. El modo lector los lee solo, de los iconos que el juego dibuja tras «73 Dominio».
- **El panel ya no se recoge al hacer clic fuera:** solo con Alt+Tab (o Win+Tab), para comparar con Wakfu al lado.
- **Escaneo del mercado:** encuentra la tabla aunque el OCR parta la cabecera en trozos, lee «Página I/54» y guarda cada precio en la rareza correcta según el filtro del Mercadillo; si es ambiguo, no lo guarda.
- **Escanear mercado:** en Mercado › «Empezar», pasa las páginas del Mercadillo («Buscar») en Wakfu y cada una se lee sola cuando se queda quieta. Guarda el precio más bajo por pieza, con fecha, y el armador lo usa. Elioscope no pulsa nada en el juego: solo mira la ventana, como una captura.
- **Mejorar mi build (Armador):** parte de lo que llevas puesto y propone cambios de una pieza, ordenados por mejora o por precio. Respeta tus objetivos de PA, PM, alcance y PW, el límite de un épico y una reliquia, las piezas bloqueadas con el candado y avisa de los engarces que se quedan en la pieza vieja. Cada cambio se aplica con un botón y se puede deshacer.
- **Épicos y reliquias en «Mejorar mi build»:** compara un épico con otro y una reliquia con otra. Para sustituir uno por una pieza común, la propuesta incluye qué pieza recupera esa rareza en otra ranura y calcula el cambio de estadísticas, el coste y los engarces de las dos piezas juntas.
- **Comparación de planes de mejora:** hasta seis alternativas con las piezas actuales y nuevas, iconos y ficha final. Las ofertas individuales y el coste configurado de ranuras cuentan para el presupuesto. Las opciones que se pasan o tienen precio pendiente conservan su etiqueta.
- **Avisos en las mejoras:** la tarjeta destaca las resistencias que pierdes y las ranuras pendientes sin valorar. Un mínimo de PA, PM, PW o alcance protege lo que ya tienes mientras sigas por debajo de la meta.
- **Mínimos y preparación en «Mejorar mi build»:** conserva por defecto los PA equipados, permite limitar la pérdida de resistencia de cada elemento y comprueba las combinaciones completas contra tus mínimos. El presupuesto distingue pieza, ranura y engarce. Una compra con gastos pendientes queda sin validar.
- **Precio medio del juego:** al leer una pieza con el modo lector se guarda el «Precio medio» que muestra Wakfu. El armador lo usa como precio cuando no tienes uno del mercado ni una compra tuya.
- **Encantamientos más despejados:** los avisos van plegados en una línea y, en pantallas anchas, los engarces y la sublimación van uno al lado del otro.
- **Modo lector:** un engarce vacío en medio ya no hace perder los siguientes («Cetwo del Wey»), y el error del OCR «rn» por «m» ya no confunde piezas parecidas («Anillo Mnívoro» frente a «Anillo kanívoro»).
- **Modo lector, piezas:** reconoce bien las ranuras de cada pieza (por tono, ya no por brillo), todos los engarces llenos aunque el icono de la estadística sea verde, rosa o celeste, y la **sublimación** («Ruina cíclica II», «Longitud III»…). Al equipar, la pieza se pone con sus engarces y su sublimación. Las etiquetas de rareza mal leídas («fpicóJ») ya no hacen perder la pieza.
- **Leído del juego:** cada pieza muestra sus ranuras con los iconos del juego y el icono de la estadística de cada engarce.
- **Hechizos leídos:** se muestran como en el juego: coste en PA y alcance con sus iconos, Efectos, Condiciones y la descripción, con las frases cortadas unidas otra vez.
- **Iconos originales de engarce:** las ranuras (cuadrado rojo, pentágono verde, triángulo azul, círculo dorado) usan los iconos del juego, leídos de tu instalación; sin ella, el dibujo de siempre.
- **Consejos del juego en la Guía:** «Qué hago» muestra uno de los ~430 consejos del propio Wakfu (el del día, y «Otro consejo»), leídos de tu instalación. Se quitan resultados de torneos, notas de parche, repetidos y restos en inglés.

## 0.1.18

### Pulido de la ventana, la Guía y el armador
- **El panel se recoge solo en el orbe** al cambiar de ventana (Alt+Tab o clic en Wakfu), salvo si lo fijaste encima. El menú y el panel ahora se cierran con animación.
- **Guía por capítulos:** pasa de página entre Misiones, Tu equipo (de dónde sale cada pieza y cuáles se quedaron atrás) y Oficios. El libro se ajusta a la altura de la ventana y sus páginas se desplazan por dentro.
- **Una build sin dueño se asigna desde la Guía** con un clic («Sí, es de…»).
- **¿Vale la pena esta reliquia o este épico?** La ficha de la pieza compara tu personaje con ella y con la mejor pieza normal de su hueco: ganas y pierdes, con veredicto. Avisa también cuando equipar una pieza te quita PA, PM, alcance o PW. (En 1.94 las corazas dan PA *o* PM; casi solo las reliquias y épicas dan las dos.)
- **Guía › Mazmorras:** busca cualquier mazmorra (nombre en cualquier idioma o nivel) y abre su guía de [wakfu.guide](https://wakfu.guide/donjons/) (de Jaivujesus y Ennano, sitio de fans no oficial) **en español** (traducida por Google) y ya colocada en su sección, en una ventana junto a Wakfu. Elioscope no copia su texto.
- **Guía › Misiones de Wakfu:** las 1.009 misiones del juego de la [Wakfu Wiki](https://wakfu.wiki.gg) (CC BY-SA 4.0, nombres en inglés), por arco: las de tu tramo de nivel con su XP, kamas y recompensas, buscador, filtro por tipo, «hecha» por personaje y XP que te queda. Se descargan al usarlas y se guardan una semana. Con Wakfu instalado, los nombres y casi todas las recompensas (objetos, gestos, títulos, mascotas) salen en español: se leen al momento de los textos de tu propio juego (nunca se copian en Elioscope). El capítulo de pasos de Elioscope pasa a llamarse «Qué hago».
- **Comparar equipo da una nota:** de 0 a 100 %, lo que tu equipo rinde frente a la propuesta del armador en PA, PM, crítico y resistencia mínima (lo que sobra en una no tapa lo que falta en otra), con lo que más falta y los huecos vacíos.
- **Builds › Grupo:** marca hasta 6 builds que jugáis juntos y ve quién cubre tanque, cura, daño, apoyo y posicionamiento, y qué clases (que no estén ya) llenarían lo que falta.
- **El HUD explica los estados:** al pasar el ratón por un estado (Huidizo, Maestro Tymador, Punto Débil…) sale lo que hace, con las palabras del propio juego: su texto o el del pasivo o hechizo que lo da. Se lee de tu instalación de Wakfu; unos 830 estados tienen explicación.
- **Aviso si Wakfu deja de escribir su registro:** si el corte de `wakfu.log` falla, Wakfu sigue mandando el daño por el chat pero no los turnos ni quién es aliado. Elioscope ahora lo detecta tras 90 s de combate y lo dice en Combate y en el HUD (con «reinicia Wakfu»), en vez de mostrar números rotos.
- **Combos explica los hechizos:** al pasar el ratón por un hechizo o un paso del combo sale lo que hace, con el texto del juego.
- **Combate ya no se rompe al empezar un combate:** con ningún aliado identificado todavía, Combos leía una selección vacía y tumbaba el panel («Cannot read properties of null»).
- **Misiones de Wakfu cargan en la app de escritorio:** la wiki faltaba en `connect-src` y WebView2 bloqueaba la descarga (en el navegador sí cargaba).
- **Iconos de estado con tilde:** el juego guarda ahora sus textos en UTF-8 y Elioscope los leía como Latin-1, así que los estados con acentos no encontraban su icono.
- **El lector de piezas aguanta los fallos del OCR:** una letra mal leída en el nombre («Capa de Neti» por «Capa de Nefi»), la etiqueta de rareza con trozos del marco («[Épicg:») y los nombres partidos en dos líneas («Hombreras de Riktus / enmascarado»).
- **La sesión de farmeo ya no sale durante un combate** (ni en Combate ni en el HUD): vuelve al acabar.
- **Si algo se rompe**, Elioscope dice qué fue y deja reintentar, en vez de la pantalla «This page couldn't load».
- **Combos:** en Combate › Combos eliges el orden de hechizos del turno de cada personaje (con los hechizos que el registro le ha visto lanzar, o «Usar mi turno habitual»). En su turno, el HUD muestra el combo con lo hecho tachado y **el siguiente hechizo iluminado**; avanza solo al leer cada lanzamiento en el registro. Hasta **4 combos por personaje con nombre** («Un enemigo», «Grupo», «Jefe»): el HUD empieza con el primero y **cambia solo** al que mejor siga lo que lanzas, indicando las otras opciones.
- **Lo que aprendiste aquí:** junto a la guía de cada mazmorra, notas sacadas de tu Diario: combates ganados y perdidos, tiempo habitual y récord, estasis que más usas, retos que fallas (y con qué hechizo), consumibles por combate y los monstruos que salen en tus derrotas.
- **«Estás jugando con X»:** si un combate muestra uno solo de tus personajes y no es el activo, Elioscope propone cambiar a él (con varios tuyos en el combate no adivina).
- **Nombres de las pestañas siempre visibles:** en ventanas estrechas salen en pequeño debajo del icono.
- **La esfera ya no sale en la barra de tareas:** solo el panel abierto aparece ahí (y en Alt+Tab).
- **Botón 📖 en el HUD:** abre la guía de la mazmorra del combate (o de la última del Diario) sin pasar por el panel; si no sabe cuál es, abre Guía › Mazmorras para elegirla.
- **La ventana de la guía es un libro:** marco de cuero y metal propio (sin el de Windows), contenido sobre pergamino sin los menús de la web, el título del capítulo que estás leyendo arriba y un botón «Mi mazmorra» para volver a la del combate.
- **La guía sale sola en combate:** Elioscope reconoce la mazmorra por los monstruos (Kaníbola → Mazmorra kanibola) o por la insignia del juego y, en el primer combate de cada mazmorra, abre su guía sin quitarle el teclado al juego (se puede apagar). En Combate queda a un clic: «Ver la guía».
- **Guía › Tu equipo** muestra cada pieza con su icono, nivel y de dónde sale.
- **Oficios › Cultivos del Peletero:** sus recursos los sueltan los monstruos, así que se listan los de sus recetas con cuántos monstruos los sueltan y la mejor probabilidad.
- **Oficios con sus iconos del juego** (vellón del Peletero, roca del Minero…), recortados de tu instalación de Wakfu y nunca empaquetados; sin instalación, la insignia del CDN. Ordenados de mayor a menor nivel y, a igual nivel, por nombre.

### Tus personajes en el centro
- **Mis personajes** (en Builds): añade los personajes con los que juegas, agrupados por cuenta y servidor. Se sugieren los nombres que ya aparecen en tu Diario.
- **Selector de personaje** en la barra superior: al cambiar, cambian sus oficios, su inventario y su última build.
- **Cada personaje tiene sus oficios e inventario.** El primero que crees se queda con lo que ya tenías apuntado.
- **Banco compartido** por cuenta y servidor, como en Wakfu: al leer piezas puedes guardarlas en el PJ o en el banco.
- **Builds de cada personaje y «Otras builds»** (para un amigo o de prueba). Al crear una build eliges para quién; cada build se puede pasar a otro personaje. Tus builds de antes quedan en «Otras builds».
- **La Guía** tiene un marcapáginas por personaje y avisa si el elegido aún no tiene build.

### Oficios como en el juego
- **Ventana de oficios** igual que la del juego: oficios de recolección y artesanía a la izquierda; Recetas y Cultivos a la derecha, con buscador, niveles mínimo y máximo, «Recetas posibles», ingredientes con ✕ (no tienes) o ! (te faltan) y páginas de 10.
- **La XP sale con tus bonos** y en color según la regla 1.94.
- **«Recetas posibles» con alcance:** este PJ, + banco, servidor o cuenta.
- Las herramientas de antes (stock, rutas y plan) siguen en «Stock, rutas y plan».

### De dónde sale cada pieza
- **En la ficha de cada pieza:** quién la tiene (tus PJ o el banco), cuántos monstruos la sueltan y con qué probabilidad, dónde te cayó según tu Diario y su precio conocido.
- **En la Guía, «De dónde sale tu build»:** cuántas piezas te faltan y si son para fabricar ya, fabricar, botín o comprar.

### Arranque y actualizaciones
- **Nuevo botón de arranque** en la barra superior, con tres opciones apagadas por defecto:
  - **Iniciar con Windows.**
  - **Abrirse y cerrarse con Wakfu.**
  - **Actualizar sola:** instala y se reinicia al terminar un combate, nunca en mitad de uno.
- **Busca actualizaciones** al arrancar y cada 4 horas.

## 0.1.17

### Aspecto de Wakfu
- **Tema del juego:** si tienes un tema de interfaz instalado en Wakfu (por ejemplo Nightflow), Elioscope puede usar sus colores. Se elige en la barra superior; solo se leen los colores de tu instalación, no se copia nada.
- **Guía como libro del juego:** pergamino a dos páginas con marco metálico; las tareas son «misiones» principales y secundarias con su objetivo y un botón para ir.
- **Mobs que pasean:** de vez en cuando un tofu, jalató, pío o larva cruza la parte de abajo, y los estados vacíos tienen mobs que saltan. Se apaga con el botón del tofu; con «reducir movimiento» no se mueven.
- **Ventanas como las del juego** en toda la app: borde negro, cabecera con degradado y estados vacíos más pequeños.


### Oficios
- **Niveles de oficio al día solos:** cuando Wakfu escribe «Peletero: … +1 nivel», Elioscope sube ese oficio en Oficios (una vez por subida). Solo mueve los oficios que ya apuntaste, porque el registro dice cuánto subes, no tu nivel.
- **¿Qué fabrico con lo farmeado?** La sesión de farmeo muestra qué recetas puedes hacer ya con lo que recogiste (y cuántas kamas dejan si tienes precios), con un botón a Oficios.
- **Regla de XP de la 1.94:** una receta da XP completa hasta 20 niveles por encima de ella, menos hasta 29 y nada desde 30. Antes Elioscope usaba la regla vieja (10 niveles), así que la ruta y las etiquetas de XP eran demasiado estrictas.
- **Bonos de XP** (gremio, Booster/VIP ×1,5, Turbo Craft ×2 y otro %): la XP de cada receta se muestra con tus bonos.
- **Iconos de objeto** en recetas, ingredientes, stock y plan; **lista de compra con casillas** para ir marcando lo que ya tienes.
- **Oficios más compacto y con el aspecto del Constructor:** las cifras van en una sola franja, los paneles llevan cabecera de Wakfu, y Recolección y Fabricación están separadas y con sus emblemas. El Libro usa la misma franja de cifras.

## 0.1.16

### Guía
- Sección nueva **¿Qué hago ahora?**: con tu build activa, tu inventario y tu diario te dice en orden qué hacer (equipo que falta o se quedó atrás, puntos sin repartir, baraja, el próximo tramo de equipo, oficios y recetas que dan kamas), con un botón que te lleva al sitio.

### Farmeo
- **Sesión de farmeo** (Combate): kamas netas y por hora, combates, XP de personajes y oficios con «sube en ~X», y lo más recogido. Se reinicia sola tras 30 min sin actividad.
- **Farmeo en el HUD:** fuera de combate, el HUD sobre Wakfu muestra kamas/h, XP/h y cuándo subes de nivel.

### Oficios
- **Recetas rentables:** coste, valor y ganancia por tanda con tus precios; orden por «Más XP» o «Más kamas».
- **Valor del stock** y precio editable por recurso.

### Mercadillo
- La pestaña **Buscar** se lee bien: nombres largos, columna «Niv.» (distingue objetos con el mismo nombre), sin filas falsas.
- **Guardar precios:** las ofertas leídas pasan a ser tus precios en Oficios.

### Modo lector
- Botón propio en la barra superior, siempre a la vista; se ilumina mientras está encendido.
- Un recuadro brillante rodea en el juego lo que se acaba de leer (verde si lo reconoce, ámbar si no), y un aviso en el HUD dice qué fue («✓ Leído: La zarpa · 4 engarces»).
- Más rápido: lee tras 250 ms quieto, reintenta si el recuadro del juego aún no se había abierto, y la primera lectura ya no sale vacía.

## 0.1.15

### Combate
- **Reinicio en mitad de un combate:** Elioscope vuelve a leer el combate desde su inicio, aunque Wakfu haya cortado `wakfu.log` en medio. Antes perdía el principio porque descartaba las líneas pendientes por encima de 512.
- **Hechizo × turno:** cuadrícula por luchador con el daño de cada hechizo en cada turno; el turno en que más pegó va recuadrado.
- **Golpes al cerrar el turno:** las explosiones que llegan justo después de pasar turno (Detonación, bombas) llevan el nombre del hechizo y no «Efectos / DoT».

### Diario
- **Mazmorras:** el cofre del jefe confirma la mazmorra y le da nombre, y las salas anteriores pasan a esa misma salida. Desde la 1.93 el cofre tiene un límite por cuenta; por eso Elioscope aprende los monstruos de cada mazmorra y la reconoce después aunque no haya cofre.
- **Historial:** gráfico por personaje del daño por turno o por combate, con comparación de tus últimos 5 combates frente a los 5 anteriores.
- **Botín:** las fichas, las esquirlas de romper objetos y los cofres muestran un icono genérico, porque Ankama no publica los originales.

### Constructor
- **Lista de builds:** todas las filas del mismo tamaño, con retrato de la clase, estadísticas, compo sugerida y comparación entre dos builds.
- **Modo lector:** lee del juego los recuadros de hechizo y de pieza, con sus engarces. **Equipar todo** pone de una vez las piezas leídas.
- El orbe avisa con ✓ cuando reconoce lo leído y con ? cuando ve un recuadro de objeto que no reconoce. Lo que no reconoce se puede consultar en Equipo › Leído del juego.
- **Compo según tu grupo:** la compo sugerida marca las clases con las que juegas a menudo.
- **Borrar builds:** cada fila tiene una papelera (dos clics para confirmar). La última build no se puede borrar, y las compras del Libro se conservan.
- **Nueva build:** las clases muestran el retrato de tu instalación de Wakfu y los roles llevan su icono del juego.
- **De dónde sale el dominio:** un dominio negativo de una pieza se muestra como «−120» en vez de «+-120».

### Seguridad
- El servidor local del HUD solo responde a tu propio equipo (defensa contra el DNS rebinding), y el combate en directo ya no es legible desde otras webs.
- La ventana principal lleva una política de seguridad de contenido (CSP).
- `serde_json` 1.0.157 corrige un desbordamiento de pila con JSON malicioso.

### Interfaz
- Animaciones cortas y coherentes en vistas, botones y listas, que se apagan si Windows tiene activado «reducir movimiento».
