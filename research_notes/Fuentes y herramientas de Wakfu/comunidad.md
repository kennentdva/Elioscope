# Herramientas y datos de la comunidad de Wakfu

Consulta del 6 de diciembre de 2026. Alcance centrado en Wakfu MMORPG y en entregables de Elioscope.

## ¿Qué API comunitaria se puede evaluar y con qué condiciones?

### Takeaway

Wakfu Space ofrece el catálogo comunitario estructurado que más interesa contrastar con el CDN. La documentación viva muestra qué rutas están realmente disponibles y cuáles son marcadores de posición. Su acceso a datos de Ankama requiere clave y condiciones propias.

### Cited Findings

- La referencia pública usa el esquema OpenAPI disponible en `/doc`. Consultado directamente mediante GET, se identificó como versión `1.0.0` y documentaba siete rutas GET: `/health`, `/me`, `/v1/message`, `/v1/items`, `/v1/items/{id}`, `/v1/dungeons` y `/v1/daily`. Las dos últimas figuran como marcadores de posición. Aunque la introducción menciona recetas, el esquema consultado carece de ruta dedicada. También carece de rutas documentadas para precios, transacciones personales y rankings de mazmorras. [OpenAPI vivo de Wakfu Space](https://api.wakfu.space/doc)
- Las dos rutas de ítems exigen `x-api-key` y permiten representaciones `enriched`, `raw` y `both`. La vista enriquecida documenta nombres localizados, rareza y tipos resueltos, etiquetas de efectos y estadísticas agregadas. Los límites declarados son 30 solicitudes/minuto y 500/día para acceso público sin clave, 120/minuto y 5.000/día con clave. [OpenAPI vivo](https://api.wakfu.space/doc)
- El apartado 9 exige aceptar las condiciones aplicables y la licencia de Ankama al crear una clave para rutas de datos de juego. Explica que Wakfu Space cuenta con autorización propia y que esa autorización no se traslada al usuario de la API. Establece uso personal y no comercial, atribución en las visualizaciones y límites a la redistribución. La referencia OpenAPI contiene una frase más amplia sobre conservar atribución al redistribuir. Para integrar, usar las condiciones detalladas y aclarar por escrito cualquier publicación de una base derivada. [Condiciones de Wakfu Space](https://wakfu.space/en/terms) · [Licencia publicada por Ankama](https://staticns.ankama.com/comm/2019_03/2019-03-11_Licence%20d%27utilisation_Donne_es%20Wakfu_v.1%20%281%29.pdf)
- El sitio tiene filtros combinados por efectos, comparación de hasta 50 ítems, best-in-slot para una estadística y ranura, distribución de estadísticas por nivel y árbol de crafting. Algunos son productos de interfaz y no contratos de API. Su página anuncia apertura futura de parte de la tecnología. La organización GitHub consultada muestra públicamente `medias` y `.github`. [Acerca de Wakfu Space](https://wakfu.space/about) · [Repositorios públicos](https://github.com/orgs/Wakfu-space/repositories)

### Inferences

- Usar Wakfu Space como referencia para contrastar efectos seleccionados, especialmente si el catálogo local deja acciones sin clasificar. No sustituir la ingesta local ni crear un espejo Supabase desde esta API sin resolver las condiciones de redistribución.

### Gaps

- No se creó cuenta, ni clave, ni se probó la exactitud de una respuesta autenticada.
- Se localizó el hilo francés enlazado por Wakfu Space sobre redistribución de JSON, pero la lectura directa del foro no devolvió su contenido. Evitar atribuir a Ankama una aprobación general a partir de dicho enlace. [Hilo francés](https://www.wakfu.com/fr/forum/592-questions/435499-redistribution-donnees-json-createurs-developpeur)

## ¿Qué existe en el mercado y qué dato puede usar Elioscope?

### Takeaway

El mercado del juego tiene señales de oferta, demanda y ventas propias. Teckium demuestra que ya existe un modelo comunitario de precios observados por servidor. Es un buen referente para presupuestos y estimaciones, y el gasto real del jugador debe depender de operaciones confirmadas.

### Cited Findings

- La wiki comunitaria describe la búsqueda del mercadillo como listado de ofertas activas y la pestaña de venta como lugar para revisar las propias publicaciones, estados vendidos o no vendidos y cobrar kamas. Las notas históricas de 1.76 citan explícitamente una columna de precio total en el historial de ventas. Las notas 1.84 documentan las ofertas de compra, y 1.86 refina la interfaz de ofertas. [Mercadillo](https://wakfu.wiki.gg/wiki/Marketplace) · [Historial de ventas en 1.76](https://wakfu.wiki.gg/wiki/Update_1.76) · [Ofertas de compra en 1.84](https://wakfu.wiki.gg/wiki/Update_1.84) · [Mejoras de 1.86](https://wakfu.wiki.gg/wiki/Update_1.86)
- Teckium ofrece estimación de rentabilidad de recetas en Wakfu con contribuciones de jugadores y muestreos de mercado propios por servidor. Permite aportar el precio visible, indica la antigüedad de la observación y requiere confirmación adicional para valores atípicos. Calcula coste por precio unitario de recursos, alternativa de fabricar los intermedios y margen descontando costes e impuestos. [Metodología de mercado de Teckium](https://teckium.fr/en/craft-profit-wakfu/)
- La Piedra de Kamas es una función distinta descrita por soporte de Ankama, relacionada con kamas y ogrinas. Debe quedar fuera de las fuentes de precios de objetos. [Soporte oficial de Ankama](https://support.ankama.com/hc/es/articles/360026294214--WAKFU-Obtener-e-intercambiar-la-Piedra-de-Kamas)

### Inferences

- Modelar `precio observado`, `oferta de compra`, `venta confirmada` y `compra confirmada` como registros distintos. La estimación de presupuesto puede consumir observaciones fechadas y marcadas como orientativas. El libro personal debe seguir usando avisos agregados, confirmación explícita y evidencia de la interfaz para detallarlos.
- Priorizar OCR de la pestaña de ventas propias y una compra existente o recibo visible. Contrastar objeto, cantidad, estado, moneda, fecha y precio unitario frente al total. Conservar fuente, fecha y servidor; el alcance de la muestra local ya inspeccionada es un aviso agregado.

### Gaps

- No se verificó una API pública oficial de cotizaciones, un historial personal de compras detallado y completo, ni un contrato autorizado para reutilizar los datos de Teckium.
- Las notas históricas documentan la existencia del historial de ventas. No se verificó todavía la disposición, las columnas y los estados de la interfaz de 1.94 mediante una captura del juego.
- No se localizó una API de ladder oficial, pública y documentada de Wakfu que pueda integrarse. La presencia de clasificaciones o recompensas en el juego no establece que exista tal API. [Referencia histórica de recompensas en ladder](https://wakfu.wiki.gg/wiki/Update_1.63)

## ¿Qué herramientas, guías y foros sirven como referencia práctica?

### Takeaway

La comunidad ya cubre ampliamente el builder, las recetas y la teoría de combate. El valor de Elioscope se concentra en combinar inventario y gasto verificable con sesiones locales. Las guías sirven para definir casos reales de prueba y enlaces contextuales.

### Cited Findings

- Wakfuli ofrece builder, catálogo de recursos/pets/recetas, códigos para compartir pestañas de cofres del merkasako, lista de adquisiciones necesarias para un build, seguimiento de planos y listas de crafting. El sitio mostraba build 1.17 del 4 de diciembre de 2026. WAKSIM anuncia compatibilidad con 1.94 e importación de Wakfuli y Zenith, además de aptitudes, encantamientos, sublimaciones, mazos y simulación táctica. Zenith sigue accesible como builder comunitario. [Wakfuli](https://wakfuli.com/tools) · [WAKSIM](https://waksim.com/?lang=en) · [Zenith](https://www.zenithwakfu.com/)
- WakfuLabs reúne guías de misiones, mazmorras y un builder comunitario, y publicó un resumen de 1.94 dedicado a Bellaphones, equipos e isla. WakfuDB, antes Wakfu Nexus, indexa objetos, monstruos, mazmorras, mapas, máquinas de fichas, misiones, títulos, emotes y drops. [WakfuLabs](https://wakfulabs.com/) · [Actualización 1.94 en WakfuLabs](https://wakfulabs.com/quests/mise-a-jour-1-94/) · [WakfuDB](https://www.wakfu.nexus/)
- MethodWakfu documenta la Brecha de Moon de nivel 171 en la Jungle de Moon, los artefactos por oleada y las diferencias entre brechas clásicas y últimas. Es una referencia de mecánicas y etiquetas para contrastar con registros, y no demuestra que esos eventos aparezcan en el archivo. [Guía de brechas de MethodWakfu](https://methodwakfu.com/pvm/les-breches-dimensionnelles/)
- WakfuCalc publica referencias prácticas de daño, curación, armadura, voluntad, reducción de PA/PM, placaje y esquiva, iniciativa y escalado Stasis. Su autor pide crédito al reutilizar recursos. El sitio no se verificó como licencia de software. Wakfu Job Calculator anuncia datos 1.94, recetas y listas de compra, filtros de sublimaciones y el nuevo límite de oficios en 245. [WakfuCalc](https://sites.google.com/view/wakfucalc/en) · [Wakfu Job Calculator](https://wakfujobcalculator.com/)
- Para investigación comunitaria se encontraron el foro francés de herramientas y el hilo francés sobre redistribución. El contenido directo quedó sin extraer. Reddit en inglés y tutoriales de la interfaz en español sirven como pistas y ejemplos, especialmente cuando se comprueba la fecha. Ninguno sustituye a los términos del proveedor ni a la versión real del cliente. [Foro de herramientas](https://www.wakfu.com/fr/forum/590-outils) · [Guía comunitaria en inglés](https://www.reddit.com/r/wakfu/comments/1fxo8ro/new_or_returning_player_wakfu_beginners_guide/) · [Ejemplo de interfaz en español](https://www.youtube.com/watch?v=lDOml55BqwI)

### Inferences

- Probar importación de un conjunto exportado de Wakfuli/Zenith con un fixture compartido por su autor o creador. La compatibilidad anunciada por WAKSIM indica que esa experiencia ya interesa. No implica que se haya verificado un esquema público para los códigos.
- Convertir casos de WakfuCalc en controles independientes del motor antes de trasladar fórmulas o habilitar nuevas mecánicas. Usar Moon 171 como caso de referencia para analizar hitos de brecha y captura visible de artefactos.
- Usar recetas oficiales del parche para el grafo de fabricación. Tomar la separación de recursos, compras y crafting de Wakfuli, Wakfu Space y Wakfu Job Calculator como criterios de UX. Para mapas y guías, comenzar por enlaces atribuidos y datos locales verificados.

### Gaps

- No se verificó una API reutilizable de WakfuDB, WakfuLabs, WAKSIM, Wakfuli ni Zenith, ni permiso para replicar sus bases completas, rutas, imágenes o textos.
- Se verificaron el directorio funcional y las capacidades que declaran los proyectos. Falta comprobar sus exportaciones reales y estimar la compatibilidad por versión.
