# Mensaje para Ankama

Texto para pedir a Ankama que revise Elioscope. Hay dos sitios donde enviarlo:

1. **Soporte de Ankama (recomendado):** <https://support.ankama.com/hc/es>. Abre un ticket de Wakfu en la categoría de preguntas sobre las reglas del juego y pega el mensaje. Es la vía que da una respuesta oficial y por escrito.
2. **Foro oficial de Wakfu:** <https://www.wakfu.com/es/foro> en español, o la categoría *Community › Tools* del foro en inglés (<https://www.wakfu.com/en/forum>). Ahí lo ven otros jugadores y los community managers, pero una respuesta en el foro no sustituye a la de Soporte.

Antes de enviarlo, cambia `[tu nombre de cuenta o personaje]` y `[tu servidor]`.

---

## Español

**Asunto:** Solicitud de revisión de una herramienta comunitaria para Wakfu: Elioscope (código abierto)

Hola, equipo de Ankama:

Soy [tu nombre de cuenta o personaje], jugador de Wakfu en [tu servidor]. Junto con otros jugadores mantengo **Elioscope**, una herramienta gratuita y de código abierto para Wakfu: <https://github.com/kennentdva/Elioscope>.

Os escribo para pedir que la reviséis y nos digáis si os parece aceptable o qué deberíamos cambiar. **No queremos saltarnos ninguna regla del juego.** Nuestro único objetivo es ayudar a los jugadores nuevos, a los que vuelven después de un tiempo y a los que se sienten perdidos a aprovechar mejor su tiempo en Wakfu.

**Qué hace:**

- **Constructor de builds:** arma y compara equipos con los datos públicos de vuestro CDN (`wakfu.cdn.ankama.com/gamedata`).
- **Estadísticas de combate:** lee los archivos de registro que Wakfu escribe en el disco del jugador (`wakfu.log` y `wakfu_chat.log`) para mostrar el daño por turno, las curas y un resumen al terminar.
- **Diario:** guarda en el PC del jugador sus salidas de mazmorra, el botín y su progreso.
- **Modo lector (apagado por defecto):** si el jugador lo activa, lee con el OCR de Windows el texto del recuadro de hechizo o de objeto que ya muestra el juego, igual que una captura de pantalla.
- **Otras lecturas de pantalla con OCR:** la ventana del mercado y del inventario, solo cuando el jugador pulsa un botón; la insignia de mazmorra y la tarjeta del enemigo, al empezar un combate (se pueden desactivar). Siempre es una captura de lo que ya se ve en pantalla.

**Qué no hace, ni hará:**

- No lee ni modifica la memoria del juego. No inyecta código, no usa hooks y no modifica el cliente.
- No intercepta ni envía paquetes de red al servidor de Wakfu.
- No envía teclas, clics ni ninguna acción al juego: no hay automatización ni macros de ningún tipo.
- No redistribuye archivos del juego. Los iconos se cargan de vuestro CDN público o de la caché local del jugador.
- Los datos del jugador se quedan en su PC. Solo se comparte algo si el jugador lo activa expresamente, y de forma anónima.

**Nuestras preguntas:**

1. ¿Es aceptable esta herramienta según las condiciones de uso de Wakfu? Si alguna función no lo es, la quitaremos o la cambiaremos sin problema.
2. Hoy el jugador puede anotar los precios del mercado a mano o leer con OCR la ventana del mercado que tiene abierta. ¿Os parece aceptable? ¿Existe alguna forma oficial de consultar los precios (por ejemplo, datos públicos)? Si no la hay, lo entendemos perfectamente: sabemos que la seguridad es muy importante para vosotros, y si nos pedís quitar la lectura del mercado, la quitaremos.

Todo el código es público y estamos encantados de explicar cualquier parte o de hacer los cambios que nos pidáis.

Muchas gracias por vuestro tiempo y por Wakfu.

Un saludo,
[tu nombre de cuenta o personaje]

---

## English

**Subject:** Review request for a community tool for Wakfu: Elioscope (open source)

Hello Ankama team,

I'm [your account or character name], a Wakfu player on [your server]. Together with other players I maintain **Elioscope**, a free and open-source companion tool for Wakfu: <https://github.com/kennentdva/Elioscope>.

We would like to ask you to review it and tell us whether it is acceptable, or what we should change. **We have no intention of breaking any of the game's rules.** Our only goal is to help new players, returning players and players who feel lost to make better use of their time in Wakfu.

**What it does:**

- **Build planner:** builds and compares equipment using the public data from your CDN (`wakfu.cdn.ankama.com/gamedata`).
- **Combat statistics:** reads the log files Wakfu writes on the player's disk (`wakfu.log` and `wakfu_chat.log`) to show damage per turn, healing and an end-of-fight summary.
- **Journal:** keeps the player's dungeon runs, loot and progress on their own PC.
- **Reader mode (off by default):** when the player turns it on, it uses Windows OCR to read the spell or item tooltip the game already shows on screen, like a screenshot.
- **Other on-screen OCR reads:** the market and inventory window, only when the player presses a button; the dungeon badge and the enemy card at the start of a fight (these can be turned off). It is always a capture of what is already on screen.

**What it does not do, and never will:**

- It does not read or modify the game's memory. It does not inject code, use hooks or modify the client.
- It does not intercept or send network packets to the Wakfu servers.
- It does not send keys, clicks or any input to the game: no automation and no macros of any kind.
- It does not redistribute game files. Icons are loaded from your public CDN or from the player's local cache.
- Player data stays on their PC. Nothing is shared unless the player explicitly turns it on, and then only anonymously.

**Our questions:**

1. Is this tool acceptable under Wakfu's terms of use? If any feature is not, we will remove or change it without hesitation.
2. Today the player can write market prices down by hand, or read the market window they have open with OCR. Is that acceptable? Is there an official way to look up prices (for example public data)? If there isn't, we fully understand: we know security matters a great deal to you, and if you ask us to remove the market reading, we will.

All the code is public, and we are happy to explain any part of it or make any change you ask for.

Thank you very much for your time, and for Wakfu.

Best regards,
[your account or character name]
