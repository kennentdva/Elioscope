# Pendiente

Actualizado el 2026-12-10 tras publicar `v0.1.27` y completar las mejoras grandes de Encantamientos, Armador y Escaneo.

## 1. Activar en Supabase (solo el dueño desde el panel SQL)
- **Cuenta en la nube (Web y Escritorio):** aplicar `supabase/migrations/004_user_workspaces.sql` en el proyecto Supabase de Elioscope para activar el registro y sincronización de builds.
- **Precios compartidos por servidor (opcional):** si el dueño aprueba `supabase/migrations/003_market_prices.sql`, aplicarla y poner `MARKET_SHARING_READY = true` en `apps/web/app/market-share.ts`.

## 2. Probar en vivo con Wakfu (con el juego abierto)
- **Escaneo del mercado** (Libro › Escanear mercado) con el Mercadillo en «Buscar» filtrado por una sola rareza:
  - Barra «n de N páginas», páginas faltantes y «Lista completa».
  - Ranuras y pergaminos de sublimación en las ofertas y en «Ver precios guardados».
  - Nombres en 2 líneas con guion o semirraya (ej. «Archiemblema – Patkilla el Caballero»).
- **Historial de precios en Libro:** publicación individual para revisión y lote pendiente de registro manual; ofertas de compra y «No vendido» fuera del registro de ventas.
- **Modo lector:** verificar que «Equipar todo» trae los elementos de «Dominio/Resistencia de N elementos» (Gafas wobóticas, Botas innovadoras, Cetwo del Wey).
- **Panel de escritorio:** solo se recoge con Alt+Tab o Win+Tab, no con un clic en Wakfu.

## 3. Más adelante (opcional)
- Guía de logros del juego.
- Modo de emergencia en Combate solo con `wakfu_chat.log` si `wakfu.log` deja de rotar.
- Publicar nueva versión: solo cuando el dueño lo pida (`AGENTS.md` §6).
