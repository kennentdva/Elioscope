# Fuentes oficiales y API de Wakfu

## ¿Qué versión y conjuntos de datos están disponibles?

### Takeaway

La versión de juego anunciada es 1.94 Bellaphones. El manifiesto vivo del CDN devolvió el identificador de datos 1.94.3.65 el 6 de diciembre de 2026. Hay datos suficientes para ítems, recetas y una parte de la recolección sin mantener tablas manuales.

### Cited Findings

- Ankama anunció el lanzamiento de 1.94 el 26 de noviembre de 2026. La actualización incluyó la clase Bellaphone, su isla, mejoras de profesiones y los dos primeros nuevos dungeons. El anuncio identifica un tercero para más adelante. El devblog en el mismo centro de noticias indica que las profesiones arrancan a nivel 1 y que las recetas llegan a nivel 245. [Noticias de Wakfu en Steam](https://steamcommunity.com/app/215080/allnews)
- La consulta HTTPS directa del manifiesto devolvió HTTP 200 y `{"version":"1.94.3.65"}`. La numeración identifica el snapshot de datos. [Manifiesto de Ankama](https://wakfu.cdn.ankama.com/gamedata/config.json)
- Los JSON públicos de la versión probada devolvieron HTTP 200 y estas cantidades de registros crudos. [Ítems, 8.522](https://wakfu.cdn.ankama.com/gamedata/1.94.3.65/items.json) · [Ítems de profesiones, 8.419](https://wakfu.cdn.ankama.com/gamedata/1.94.3.65/jobsItems.json) · [Tipos de equipo, 32](https://wakfu.cdn.ankama.com/gamedata/1.94.3.65/equipmentItemTypes.json) · [Tipos de ítem, 80](https://wakfu.cdn.ankama.com/gamedata/1.94.3.65/itemTypes.json).
- Las tablas de fabricación tienen IDs, cantidades, requisitos de nivel y referencias relacionales. [Recetas, 5.460](https://wakfu.cdn.ankama.com/gamedata/1.94.3.65/recipes.json) · [Resultados, 5.460](https://wakfu.cdn.ankama.com/gamedata/1.94.3.65/recipeResults.json) · [Ingredientes, 34.177](https://wakfu.cdn.ankama.com/gamedata/1.94.3.65/recipeIngredients.json).
- También se verificaron [estados, 295](https://wakfu.cdn.ankama.com/gamedata/1.94.3.65/states.json) · [acciones, 74](https://wakfu.cdn.ankama.com/gamedata/1.94.3.65/actions.json) · [botines de recolección, 662](https://wakfu.cdn.ankama.com/gamedata/1.94.3.65/harvestLoots.json) · [propiedades, 10](https://wakfu.cdn.ankama.com/gamedata/1.94.3.65/itemProperties.json). `harvestLoots` incluye referencias `itemId`, `listId`, tasas y cantidades. Identificar el nodo o zona requerirá una relación comprobada.
- El índice de la enciclopedia respondió 200. Expone clases, profesiones, monstruos, consumibles, recursos, armas, armaduras, accesorios, sets, mascotas, monturas y compañeros. [Enciclopedia oficial](https://www.wakfu.com/en/mmorpg/encyclopedia)

### Inferences

- Conservar el manifiesto y versionar por su valor. Validar y deduplicar IDs antes de publicar un catálogo, dado que `items` y `jobsItems` se solapan. Reutilizar las cantidades oficiales para un árbol de recetas y cruzar los requisitos de profesiones con el devblog de la misma versión.
- La enciclopedia sirve de contraste humano para localizar inconsistencias. La documentación consultada no establece un contrato JSON de esa interfaz.

### Gaps

- Las rutas directas candidatas `spells.json`, `monsters.json`, `dungeons.json`, `breeds.json`, `jobs.json` y `jobsRecipes.json` devolvieron 403 bajo este snapshot. Solo se verifican esas rutas, sin inferir que dichos datos sean inexistentes en todos los servicios de Ankama.
- Las revisiones correctivas del cliente y la versión del catálogo tienen nomenclaturas diferentes. El manifiesto verifica el snapshot, mientras que el anuncio de Ankama verifica la rama de juego 1.94.

## ¿Existe una API utilizable para Elioscope?

### Takeaway

El CDN es una fuente oficial de JSON estáticos. La API documentalmente verificable hallada es Wakfu Space, un servicio comunitario centrado actualmente en consultas de ítems.

### Cited Findings

- La especificación OpenAPI publicada es v1.0.0 con siete rutas. Las rutas `/v1/items` y `/v1/items/{id}` requieren clave. `/v1/dungeons` y `/v1/daily` figuran como placeholders. Las otras tres rutas son `/health`, `/me` y `/v1/message`. No aparecen precios, órdenes, historial de ventas o inventario del personaje en la especificación. [OpenAPI de Wakfu Space](https://api.wakfu.space/doc)
- La búsqueda de ítems admite nombre, locale, tipo, categoría, rareza, nivel y hasta cien resultados por página. Sus vistas `raw` y `enriched` permiten un contraste acotado del catálogo o del normalizador cuando se cuenta con una clave. [OpenAPI de Wakfu Space](https://api.wakfu.space/doc)
- Wakfu Space se describe como sitio no oficial. La interfaz ofrece catálogo, comparador, estadísticas, best-in-slot y árboles de fabricación. Su operador afirma que Ankama le autorizó a redistribuir. Las condiciones vigentes publicadas el 23 de octubre de 2026 piden clave personal, aceptación de la licencia, 120 consultas por minuto y 5.000 por día, con la clave fuera del cliente. El permiso propio de Wakfu Space no se extiende a sus usuarios. [Sobre Wakfu Space](https://wakfu.space/about) · [Términos de la API](https://wakfu.space/en/terms#api-wakfu-space)
- La organización GitHub de Wakfu Space muestra dos repositorios públicos, `.github` y `medias`. La página del proyecto anuncia una intención de publicar otros sistemas como código abierto o API. [Organización GitHub](https://github.com/Wakfu-space)

### Inferences

- Comparar pequeñas muestras mediante Wakfu Space podría detectar divergencias del normalizador local con una clave obtenida de acuerdo con sus términos. El catálogo directo versionado ya cubre el flujo base y no merece añadir un servicio externo como requisito del cliente.
- El contrato disponible no resuelve el historial automatizado de mercado. Separar cotizaciones observadas en pantalla y movimientos confirmados evita transformar listados en transacciones.

### Gaps

- No se localizó una API pública oficial documentada de Ankama para precios/órdenes del mercadillo, historial de cuenta o inventario de personaje. La prueba de búsqueda no demuestra ausencia de integraciones privadas o futuras.
- La verificación se limitó al contrato público de Wakfu Space. No se abrió cuenta ni se solicitó clave.

## ¿Qué permiten las fuentes y qué falta confirmar?

### Takeaway

La licencia de datos de Ankama cubre un uso personal y no comercial con atribución y límites de cesión. La documentación del foro resulta inaccesible desde el entorno. Un uso pasivo es una decisión técnica de Elioscope, no un aval del juego.

### Cited Findings

- Se leyó directamente el PDF oficial completo de tres páginas, v1 del 11 de marzo de 2019. La sección 1 concede licencia limitada, personal, no comercial y no transferible para usar los JSON en un proyecto. Exige el crédito de Wakfu MMORPG a Ankama Studio con año actual. La sección 2 prohíbe sublicenciar, ceder y transferir los datos o la licencia. La sección 4 conserva la aplicación de los demás acuerdos de Ankama. [Licencia oficial de datos](https://staticns.ankama.com/comm/2019_03/2019-03-11_Licence%20d%27utilisation_Donne_es%20Wakfu_v.1%20%281%29.pdf)
- Soporte de Ankama trata la automatización de acciones y programas de terceros prohibidos como infracciones. Incluye ejemplos de acciones automatizadas de combate, intercambio o venta. Las instrucciones oficiales de diagnóstico señalan que el launcher permite abrir la carpeta de logs. [Conductas de riesgo](https://support.ankama.com/hc/es/articles/360015168678--Qu%C3%A9-comportamientos-inadecuados-se%C3%B1alar-al-soporte) · [Qué es un bot](https://support.ankama.com/hc/en-us/articles/203692596-What-is-a-bot) · [Diagnóstico Wakfu](https://support.ankama.com/hc/en-us/articles/17045319145361--WAKFU-Issues-with-the-WAKFU-game)
- El navegador web devolvió un desafío de JavaScript para la categoría inglesa y no pudo leer el hilo francés. Las consultas HTTPS directas a los tres enlaces devolvieron HTTP 202 y cuerpo vacío. [Foro 590 inglés](https://www.wakfu.com/en/forum/590-tools) · [Hilo oficial francés sobre JSON](https://www.wakfu.com/fr/forum/590-outils/416762-donnee-json) · [Pregunta sobre redistribución](https://www.wakfu.com/fr/forum/592-questions/435499-redistribution-donnees-json-createurs-developpeur)

### Inferences

- La arquitectura debe diferenciar descarga local desde el origen oficial y redistribución de copias desde un instalador, exportación, web estática o API compartida. Solicitar confirmación de permiso para la distribución concreta antes de publicar datos o imágenes de Ankama y aplicar atribución. Una licencia MIT de un parser separado no cambia las condiciones de los recursos.
- El uso local y deliberado de archivos de logs y captura de ventana mantiene los límites elegidos por Elioscope. El lanzamiento público de estas funciones merece revisión del caso concreto, en especial la política de tratamiento de logs sin subir conversaciones o nombres.

### Gaps

- No se pudo leer una regla específica del foro 590 sobre OCR, overlays o lectura pasiva. Tampoco se encontró un aval oficial de Ankama sobre Elioscope. Queda pendiente precisar permisos para un empaquetado público.
