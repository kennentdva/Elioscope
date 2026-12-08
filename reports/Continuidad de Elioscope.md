# Continuidad de Elioscope · 7 de diciembre de 2026

## Punto de retorno

- La portada y la guía para streamers están publicadas en GitHub en el commit `5c82163`. Se verificó que el repositorio y la guía son públicos. El último instalador verificado es `v0.1.11`. [Repositorio](https://github.com/kennentdva/Elioscope) · [Guía publicada](https://github.com/kennentdva/Elioscope/blob/main/docs/como-funciona.md) · [Descarga publicada](https://github.com/kennentdva/Elioscope/releases/latest)
- El árbol local está en `main`, con `3a26212` como último commit local y cambios pendientes. La referencia local `origin/main` todavía apunta a `fe2c433`. El cambio público de documentación salió de una copia separada y solo incluyó el README y la guía. Al retomar, conservar el árbol de trabajo y reconciliar la referencia remota antes de preparar otro push.
- `.elioscope/checkpoints/continuidad-2026-12-07/` contiene `BASE`, el parche de cambios rastreados desde esa base y copias de los archivos de trabajo nuevos. Para recuperar sobre una copia limpia de la base, revisar primero `git apply --check` sobre el parche y copiar `new-files/` conservando las rutas. El punto anterior del Constructor sigue disponible en `.elioscope/checkpoints/constructor-verificado-2026-12-07/`.

## Estado local

| Área | Resultado |
| --- | --- |
| Constructor | Equipo, Armador, Aptitudes, Hechizos, Encantamientos y Resumen. Filtros del catálogo, fijaciones, confirmación de incompatibilidades, variantes, cobertura de códigos `e1` y envío a Oficios. |
| Regresiones | Tres recorridos previos en navegador más el caso de consentimiento de Comunidad. CI de Windows y el flujo de publicación incluyen la suite de navegador en los archivos locales. |
| Transparencia | El ajuste de **insignia de mazmorra y estasis** controla el OCR automático de esa insignia. Las preferencias antiguas conservan el valor activado por defecto. **Comunidad** permite previsualizar el próximo lote antes de activar el envío y pide confirmación. |
| Escritorio | La app de escritorio que se abrió para el usuario fue anterior a los últimos cambios de transparencia. La exportación web y las pruebas del código actual están verificadas. Falta volver a compilar y abrir la variante debug con la última exportación para la prueba visual en Windows. |

## Verificación ejecutada

- `node --test scripts/*.test.ts apps/web/app/*.test.ts` — 129 aprobadas.
- `pnpm test:browser` — 4 recorridos aprobados. Usa perfiles aislados, tráfico externo bloqueado y datos ficticios para compras, Diario y Comunidad.
- `cargo test --workspace --locked --offline` — 105 aprobadas y 6 omitidas. Incluye el lector Steam/Ankama y la prueba del control de OCR de mazmorra.
- `npm run build` en `apps/web` — exportación estática y TypeScript aprobados.

## Retomar

1. Comprobar el estado local y remoto de Git. Preparar los cambios de aplicación y CI para revisión cuando el usuario autorice commit o push.
2. Para probar la última compilación de escritorio, usar `cargo build --locked --offline` en `apps/desktop/src-tauri`. Antes de cerrar o abrir Elioscope, verificar que la última marca de combate en `%APPDATA%\zaap\gamesLogs\wakfu\logs\wakfu.log` sea `End fight`. Abrir `target\debug\elioscope-desktop.exe` con `Start-Process -WindowStyle Hidden`.
3. En Windows, comprobar el HUD en una partida real y apagar por separado la tarjeta automática del enemigo y la lectura de la insignia de mazmorra. Validar que el daño siga llegando desde el registro. Revisar también la escena de OBS si se usa para el directo.
4. Con una instalación y datos de prueba aislados, probar la actualización desde un instalador anterior. Después, compactar el formulario del Libro para que **Confirmar compra** quede visible a 960 × 660. La baraja requiere confirmar los desbloqueos y efectos específicos de cada hechizo con datos verificables.

Reglas de esta sesión para retomar. Los tests usan datos ficticios y mantienen aislados los datos reales. Las compilaciones locales de escritorio son debug. Wakfu se usa como fuente de archivos y capturas, con las acciones de juego a cargo del jugador.
