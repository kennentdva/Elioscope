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

## 3. Ideas y mejoras para próximas sesiones
- **Importar builds desde Zenith:** pegar un enlace o código de Zenith y convertirlo a Elioscope en 1 clic (clave para atraer jugadores a Elioscope Web).
- **Simulador de combo completo (12–13 PA) en Combate:** usar la baraja y la ficha actual para calcular el daño de una rotación completa del turno (frente/espalda, crítico, resistencias del objetivo).
- **Valoración de sublimación en ofertas del mercado:** destacar y valorar cuando una oferta del Mercadillo ya incluye la sublimación deseada de la build.
- **Guía de logros** del juego (similar a la pestaña de Misiones).
- **Modo de emergencia en Combate** solo con `wakfu_chat.log` si `wakfu.log` deja de rotar.
- Publicar nueva versión: solo cuando el dueño lo pida (`AGENTS.md` §6).
