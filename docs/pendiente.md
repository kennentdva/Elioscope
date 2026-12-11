# Pendiente

Actualizado el 2026-12-10 tras publicar `v0.1.27` y completar las mejoras grandes de Encantamientos, Armador y Escaneo.

## 1. Supabase (hecho)
- **Cuenta en la nube (`user_workspaces`, migración 004):** aplicada y verificada en `ndqaptldjharlkybiidu` con RLS estricto.
- **Precios compartidos por servidor (`market_reports` + `market_latest` + `pg_cron`, migración 003):** aplicada y activada (`MARKET_SHARING_READY = true`).
- **Pendiente — migración 005 (`005_market_reports_clock_margin.sql`):** acepta precios con la hora del PC hasta 10 min adelantada. Aplicarla a mano en el editor SQL de `ndqaptldjharlkybiidu` (la conexión de las IA es de solo lectura).

## 2. Probar en vivo con Wakfu (con el juego abierto)
- **Escaneo del mercado** (Libro › Escanear mercado) con el Mercadillo en «Buscar» filtrado por una sola rareza:
  - Barra «n de N páginas», páginas faltantes y «Lista completa».
  - Ranuras y pergaminos de sublimación en las ofertas y en «Ver precios guardados».
  - Nombres en 2 líneas con guion o semirraya (ej. «Archiemblema – Patkilla el Caballero»).
- **Historial de precios en Libro:** publicación individual para revisión y lote pendiente de registro manual; ofertas de compra y «No vendido» fuera del registro de ventas.
- **Modo lector:** verificar que «Equipar todo» trae los elementos de «Dominio/Resistencia de N elementos» (Gafas wobóticas, Botas innovadoras, Cetwo del Wey).
- **Panel de escritorio:** solo se recoge con Alt+Tab o Win+Tab, no con un clic en Wakfu.

## 3. Ideas y mejoras
- **Hecho (2026-12-11, sin publicar):** pegar lista de piezas (sirve para Zenith sin usar su API), «Mi turno» en la Baraja, aviso de sublimación en ofertas, Guía › Logros y modo de emergencia con `wakfu_chat.log`.
- **Probar en vivo:** el modo de emergencia solo se puede comprobar cuando Wakfu deje de escribir `wakfu.log`; la lista de piezas, pegando una build real copiada de Zenith.
- **Logros en español:** los nombres salen de la wiki en inglés; falta buscar su texto en `i18n_es.jar` como se hace con las misiones.
- Publicar nueva versión: solo cuando el dueño lo pida (`AGENTS.md` §6).
