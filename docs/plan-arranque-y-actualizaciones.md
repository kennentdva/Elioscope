# Plan: abrirse con Wakfu y actualizarse sola (hecho, sin commit)

Lo pidió el dueño el 2026-12-09. **Hecho el mismo día, sin commit** en `launch.rs` y `launch-settings.tsx` (ver `CHANGELOG.md`). Lee antes `AGENTS.md`: solo se miran procesos y ventanas, sin tocar el juego.

## Qué hay hoy

- Antes, `updater.rs` buscaba actualizaciones una sola vez, unos 4 s después de arrancar (`spawn_startup_check`); ahora lo hace `launch.rs`, al arrancar y cada 4 h. Si encuentra una, el jugador actualiza y reinicia con un clic.
- `main.rs` ya impide abrir dos Elioscope a la vez; su comentario cuenta como lanzamientos el acceso directo, el inicio automático y el reinicio tras actualizar.

## Qué se quiere

1. **Abrirse con Wakfu y cerrarse con él.**
   - Un vigilante muy ligero que arranca con Windows sin ventana. Cuando aparece el proceso de Wakfu, abre Elioscope; cuando Wakfu se cierra, lo cierra.
   - Para detectarlo basta con la lista de procesos; `combat/source.rs` ya sabe qué instalaciones están en marcha.
   - Se apaga en Ajustes. El jugador elige si se inicia con Windows.
   - Con varios clientes de Wakfu abiertos (multicuenta), se cierra solo cuando se cierra el último.
   - No cerrar a mitad de algo sin guardar, como una lectura OCR o una ficha a medio editar.
2. **Buscar actualizaciones con frecuencia.** Lo primero al arrancar, como ya hace, y después cada **3 a 5 h** mientras siga abierto.
3. **Actualizar sola si el jugador lo permite.**
   - Ajuste «Actualizar automáticamente», apagado por defecto.
   - Si está encendido, descarga en segundo plano. Instala y reinicia **solo justo después de que acabe un combate**, nunca a mitad de uno; el fin de combate ya se detecta en `combat/mod.rs`.
   - Tras reiniciar, un aviso corto: «Elioscope se actualizó a la vX.Y.Z».
   - Si la actualización falla, no se reintenta en bucle: avisa y espera a la siguiente comprobación.

## Pruebas

- Lógica pura con pruebas para «¿toca comprobar?» (tiempo desde la última vez) y «¿se puede reiniciar ya?» (combate abierto, ajuste apagado…).
- Sin descargas reales en las pruebas: el actualizador se simula.

## Pendiente: traductor local para las guías de mazmorra (anotado 2026-12-09)

Hoy la guía de wakfu.guide (solo en francés) se abre traducida por el proxy de Google
(`wakfu-guide.translate.goog`) en la ventana `dungeon-guide`. El dueño prefiere no depender de Google.

Idea acordada a falta de decidir cuándo:
- Traducir **en el equipo** con los modelos de Firefox Translations (Bergamot, Mozilla, licencia libre),
  como el traductor del navegador: la ventana abre la página original y se sustituye el texto en pantalla.
  Nada se copia ni se guarda en la app (no publicar el texto de wakfu.guide: es de sus autores).
- Comprobar primero si hay modelo directo fr→es; si no, fr→en→es.
- Descargar los modelos (~30–40 MB) la primera vez y guardarlos en la caché local.
- Traducir primero la sección de la mazmorra que toca y luego el resto.
