# Cómo funciona Elioscope

Elioscope es un proyecto comunitario independiente. En Windows, el contador de combate usa los registros que Wakfu escribe en el equipo. El HUD es una ventana separada, y el reconocimiento de texto (OCR) procesa imágenes de la ventana de Wakfu con herramientas de Windows. El Constructor y Oficios también se pueden usar con Wakfu cerrado.

## ¿Me pueden sancionar por usarlo?

Elioscope no cuenta con una aprobación pública verificable de Ankama. Solo Ankama puede confirmar cómo aplica sus reglas a una versión o función concreta. Sus condiciones regulan, entre otras cosas, la modificación del cliente, la automatización y la interferencia con los protocolos del juego. Esta página describe el comportamiento del código para que puedas evaluarlo y, si quieres una respuesta oficial, consultar a Soporte con el enlace de la versión exacta. [Condiciones de Wakfu publicadas en Steam](https://store.steampowered.com/eula/215080_eula_0?eulaLang=spanish) · [Soporte de Ankama](https://support.ankama.com/hc/es)

El código del lector abre los archivos del juego en modo de lectura. Elioscope no lee la memoria de Wakfu, no inyecta código, no modifica sus archivos, no intercepta su tráfico de red y no simula clics, teclas ni acciones de juego. Para localizar la instalación y colocar el HUD consulta a Windows por procesos y ventanas. La lectura automática de la tarjeta del enemigo observa un clic derecho real durante el combate. El jugador hace ese clic. [Lector de registros](../apps/desktop/src-tauri/src/combat/log_reader.rs) · [Ventana del HUD y detección del clic](../apps/desktop/src-tauri/src/combat/ingame_window.rs)

## Qué hace en cada momento

| Momento | Qué ocurre |
| --- | --- |
| **Al abrir Elioscope para Windows** | Busca los registros de Steam o Ankama Launcher y escucha sus líneas nuevas. Arranca el servicio local del HUD y consulta a GitHub si hay una actualización. |
| **Durante el combate** | Interpreta eventos de `wakfu_chat.log` y `wakfu.log` para calcular daño, curas, turnos y otros datos que aparecen en el registro. Los clics pasan al juego en la zona informativa del HUD. Los controles y asas de Elioscope pertenecen a su propia ventana. |
| **Al abrir una tarjeta de enemigo** | Con la opción de lectura automática activada, captura la ventana tras el clic derecho del jugador en combate e intenta leer la tarjeta visible. También se puede pedir desde el HUD. |
| **Al comenzar o terminar un combate** | Intenta leer el indicador de mazmorra y estasis de la ventana. Lo intenta al empezar y repite al terminar si el combate aún carece de esa marca. El Diario guarda el resultado junto con el resumen del combate. |
| **Al pedir una lectura del mercado o del inventario** | **Leer ventana de Wakfu** analiza el mercadillo visible. **Leer mis piezas desde Wakfu** examina el inventario visible. La operación del Libro se registra cuando la confirmas en Elioscope. Compras, ventas y movimientos en Wakfu los haces tú. |
| **Al armar un set o calcular una receta** | Usa el catálogo incluido, el motor local y los datos que has guardado en Elioscope. Equipar una propuesta cambia tu conjunto en Elioscope. El juego queda a cargo del jugador. |
| **Al usar OBS** | El HUD ofrece una fuente de navegador en `127.0.0.1`, accesible desde el mismo PC. Si la agregas a una escena, OBS muestra lo que esa fuente presenta, incluidos los datos de combate visibles. |

Código para revisar. [Procesamiento de combate y Diario](../apps/desktop/src-tauri/src/combat/mod.rs) · [Captura y OCR](../apps/desktop/src-tauri/src/ocr.rs) · [Capturas de combate](../apps/desktop/src-tauri/src/combat/enemy_card.rs) · [Fuente local del HUD](../apps/desktop/src-tauri/src/combat/overlay_server.rs)

## Qué guarda y cuándo usa internet

- **En tu equipo.** Conjuntos, inventario, movimientos del Libro, Diario, detalles de combate y ajustes. La app procesa localmente los registros y las capturas de OCR. Los archivos de registro y las imágenes de OCR no se suben a un servidor de Elioscope.
- **GitHub Releases.** Consulta disponibilidad de actualizaciones de la app. Cuando eliges instalar una actualización, el actualizador comprueba su firma. [Actualizador](../apps/desktop/src-tauri/src/updater.rs) · [Configuración de la firma](../apps/desktop/src-tauri/tauri.conf.json)
- **Iconos públicos.** Carga imágenes de Ankama y Wakassets según la pantalla que uses y el modo de iconos. [Origen de los iconos](../apps/desktop/src-tauri/src/combat/icons.rs) · [Iconos del Constructor](../apps/web/app/armory.tsx)
- **Comunidad.** Puede consultar estadísticas agregadas de Supabase con el envío desactivado. Compartir aportes está apagado por defecto. Si lo activas, se envían automáticamente fichas resumidas de sets y combates en grupo, junto a un identificador aleatorio de instalación. Incluyen clase, nivel, roles y piezas del set, o nivel, estasis, composición, proporciones de daño y curación, resultado, duración y mazmorra del combate. El formato omite los campos de nombre de personaje, cuenta, chat y capturas. El título de la mazmorra es editable, así que evita escribir datos personales ahí si usas Comunidad. **Ver lo que se enviará** muestra los aportes pendientes mientras la opción está activada. [Qué se comparte](../apps/web/app/share-format.ts) · [Conexiones de Comunidad](../apps/web/app/community.ts) · [Controles de Comunidad](../apps/web/app/community-box.tsx)

## Controles para una primera prueba o un directo

1. Para conocer la app antes de usarla en partida, abre **Constructor** u **Oficios** con Wakfu cerrado.
2. En **Combate**, pulsa **HUD activo** para ocultarlo. En **HUD / OBS / Iconos** puedes desactivar la lectura automática de la tarjeta del enemigo y revisar **Mostrar el HUD en transmisiones y capturas**. Esta última opción viene desactivada. Si añadiste la fuente local a OBS, revisa esa escena en la vista previa de OBS. Ocultar el HUD controla la ventana. Para detener la lectura, usa los controles del paso siguiente.
3. **Pausar lectura** deja de procesar los eventos nuevos, aunque el lector sigue avanzando su posición en el archivo. Para cerrar el proceso y detener la actividad en segundo plano, elige **Salir de Elioscope** en la bandeja de Windows.
4. Si encuentras un fallo, comparte el diagnóstico de la app o un ejemplo ficticio. Revisa los nombres y el chat que puedan aparecer en capturas antes de publicarlas. [Reportar un problema](https://github.com/kennentdva/Elioscope/issues)

En **Combate → HUD / OBS / Iconos** están los ajustes de capturas y del HUD, haya o no combates registrados. El interruptor de lectura de la insignia de mazmorra solo controla ese OCR. El contador sigue usando registros locales. En **Constructor → Comunidad → Compartir mis datos**, **Ver datos antes de compartir** permite revisar el siguiente lote incluso con el envío desactivado. Activar el envío automático requiere confirmación.
