# Pendiente para la próxima sesión

Anotado el 2026-12-09, antes de una mudanza. Lo hecho hasta aquí está en `CHANGELOG.md` › «Sin publicar».

## 1. Probar con Wakfu de verdad (lo primero)
- **Escaneo del mercado** (Libro › Escanear mercado), con el Mercadillo en «Buscar» filtrado por **una sola rareza**:
  - ¿Sube la barra «n de N páginas»?
  - ¿Salen las páginas que faltan y «Lista completa» al terminar?
  - ¿Aparecen los objetos con sus ranuras en la lista?
  - ¿Aparece el pergamino junto a las ranuras de las ofertas que tienen sublimación? Compruébalo también en «Ver precios guardados».
  - Hasta ahora solo se probó con capturas fijas.
- **Historial de precios en Libro:** tras un escaneo real, comprobar que el informe conserva páginas, filas y piezas al reiniciar. Probar «Leer mis objetos en venta» con una publicación individual y un lote. La publicación individual debe aparecer para revisión y el lote debe quedar pendiente de registro manual. Las ofertas de compra y «No vendido» deben quedar fuera del registro de ventas.
- **Ranuras de las ofertas** en Armador › «Mejorar mi build»: ¿cuadran con las del juego (vacías o con engarce, colores)? Pon el coste por ranura.
- **Elementos de las piezas:** vuelve a leer el equipo con el modo lector y pulsa «Equipar todo». ¿Llegan los elementos de «Dominio/Resistencia de N elementos» sin marcarlos a mano?
- **Gafas wobóticas:** la prueba usa la versión legendaria de nivel 155 y tres líneas «38 Dominio de melé». El casco aporta 36 de base más 114 de engarces. La regresión del Constructor verifica el recuento de «Equipar todo», los tres iconos y el total de 150 de melé en una build de prueba.
- **Botas innovadoras y Cetwo del Wey:** verificar una lectura nueva con Wakfu. Las botas deben mostrar los cuatro engarces de resistencia a tierra (40 cada uno). El bastón debe mostrar tres engarces de distancia (38 cada uno) y la ranura azul vacía. Probar el bastón también cuando la ficha se abre por encima del cursor.
- **Panel:** solo debe recogerse con Alt+Tab o Win+Tab, no con un clic fuera.

## 1b. Precios compartidos por servidor (Supabase)
- Revisar con el dueño `supabase/migrations/003_market_prices.sql`. Si lo aprueba:
  1. aplicarla en el proyecto de Comunidad;
  2. poner `MARKET_SHARING_READY = true` en `apps/web/app/market-share.ts`;
  3. probar con dos instalaciones.
- Riesgo conocido: cualquiera puede enviar precios falsos. La mediana por instalación lo suaviza cuando hay varios jugadores, pero no con uno solo.

## 2. Overlay más compacto (hecho en Armador/Constructor; revisar resto si hace falta)
- Hecho: lavado visual estilo Wakfu en el Constructor/Armador (cabeceras petrol-teal, rejilla 2×2, candados, ficha flotante al pasar el ratón, menos texto de ayuda, iconos originales en todas las vistas).
- Opcional: revisar con capturas si queda alguna pestaña secundaria por compactar.

## 3. Revisión antes de publicar (hecho)
- Pasada completa de seguridad y rendimiento aplicada (`links.rs`, `icons.rs`, `game_assets.rs`, `overlay_server.rs`, `wakfu_theme.rs`, `combat/mod.rs`, `market-scan.ps1`, `quests-logic.ts`, `003_market_prices.sql`, `builder-logic.ts`, `builder.tsx`, `catalog-explorer.tsx`, `upgrade-logic.ts`, `job-window-logic.ts`).
- `v0.1.20` publicada en GitHub Releases (instalada en el PC del dueño) y **Elioscope Web** publicada en GitHub Pages (`https://kennentdva.github.io/Elioscope/`, sin Diario, sin Libro, sin logs ni OCR).

## 3b. Siguiente paso acordado: Cuenta sencilla y sincronización en la nube (Elioscope Web)
- **Objetivo:** que cualquier jugador de `https://kennentdva.github.io/Elioscope/` pueda crear una cuenta sencilla **opcional** (sin obligar a registrarse para usar la web) para no perder sus builds, personajes y oficios al cambiar de navegador o de PC.
- **Diseño acordado ($0/mes con Supabase):**
  1. **Autenticación sencilla (Supabase Auth):** correo + contraseña (o enlace mágico) — opcionalmente añadir Discord después.
  2. **Tabla `user_workspaces`** (nueva migración `supabase/migrations/004_user_workspaces.sql`):
     - `user_id uuid primary key references auth.users(id) on delete cascade`
     - `workspace jsonb not null` (límite de tamaño razonable, validado con `normalizeWorkspace`)
     - `updated_at timestamptz not null default now()`
     - **RLS estricto:** `auth.uid() = user_id` para `select`, `insert`, `update`, `delete` (cada jugador solo accede a sus propios datos).
  3. **UX local-first en la web:**
     - Botón discreto «Cuenta / Nube» en la barra superior (modal pequeño: Iniciar sesión / Crear cuenta / Cerrar sesión).
     - Al iniciar sesión: sincroniza el espacio de trabajo local con la nube (si hay datos en ambos lados, pregunta si cargar la nube o subir lo local, nunca borra sin aviso) y guarda automáticamente los cambios con debounce.
     - Si no inicia sesión, sigue funcionando 100 % local en IndexedDB + Exportar/Importar respaldo JSON.
  4. **Pruebas:** lógica pura en `cloud-sync-logic.ts` + `cloud-sync-logic.test.ts` (conflictos local vs nube, validación de payload, sin llamadas reales a Supabase en tests).

## 4. Más adelante
- «Archiemblema – Patkilla el Caballero»: los nombres en dos líneas del Mercadillo no se reconocen.
- Sumar al optimizador el coste en kamas de rehacer engarces.
- Mejoras de varias piezas a la vez.
- Encantamientos en columnas, como Zenith.
- Guía de logros, modo de emergencia solo con el chat y traductor local.
- Publicar versión: solo cuando el dueño lo pida (`AGENTS.md` §6).
