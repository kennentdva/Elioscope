# Seguridad

## Cómo avisar de un fallo

Si encuentras un fallo de seguridad, **no abras una issue pública**. Usa [Report a vulnerability](https://github.com/kennentdva/Elioscope/security/advisories/new) en la pestaña *Security* del repositorio. Respondemos lo antes posible y publicamos el arreglo en una versión nueva.

## Qué protege Elioscope

- **Juego limpio:** Elioscope no lee ni escribe la memoria de Wakfu, no inyecta código, no toca la red del juego y no envía teclas ni clics. Solo lee los archivos de registro que Wakfu escribe en tu disco y capturas de lo que ya se ve en pantalla.
- **Servidor local del HUD** (`127.0.0.1`):
  - Solo responde a peticiones con el `Host` de tu propio equipo, como defensa contra el DNS rebinding.
  - El combate en directo (`/events`) no se puede leer desde otras webs.
  - Las acciones del HUD exigen una cabecera propia.
- **Ventana de la app:** lleva una política de seguridad de contenido (CSP), que solo permite los dominios que usa: los iconos de Ankama y de Wakassets y la Comunidad.
- **Actualizaciones:** van firmadas, y la app rechaza cualquier instalador que no lleve esa firma.
- **Datos:** tus builds, diario y registros se quedan en tu PC. La Comunidad es opcional y anónima.

## Versiones con soporte

Solo la última versión publicada recibe arreglos.
