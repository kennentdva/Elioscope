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
- **Publicado en 0.1.34:** reto del combate en grande, deshacer/rehacer, notas, exportar imagen, cifras por pieza, planificador de varias builds, logros en español, «Mi turno» automático y filtros por build.
- **Probar en vivo el reto:** solo se pudo calibrar con una captura a mitad de combate (sin texto del reto). Si al empezar un combate no sale, mirar qué lee el OCR en ese momento y ajustar `find_challenge` (`combat/challenge.rs`).
- **Probar en vivo:** modo de emergencia, lista de piezas copiada de Zenith y daño leído por el lector.
- **Zenith:** importar enlaces directos solo si sus autores dan permiso. No saltarse su bloqueo.
- **Wakfuli tiene además:** builds públicas con buscador, Plandex (planos) y cofres de cuenta. Pendiente de decidir.
- Publicar nueva versión: solo cuando el dueño lo pida (`AGENTS.md` §6).
