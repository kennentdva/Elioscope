# Pendiente para la próxima sesión

Anotado el 2026-12-09, antes de una mudanza. Lo hecho hasta aquí está en `CHANGELOG.md` › «Sin publicar».

## 1. Probar con Wakfu de verdad (lo primero)
- **Escaneo del mercado** (Libro › Escanear mercado), con el Mercadillo en «Buscar» filtrado por **una sola rareza**:
  - ¿Sube la barra «n de N páginas»?
  - ¿Salen las páginas que faltan y «Lista completa» al terminar?
  - ¿Aparecen los objetos con sus ranuras en la lista?
  - Hasta ahora solo se probó con capturas fijas.
- **Ranuras de las ofertas** en Armador › «Mejorar mi build»: ¿cuadran con las del juego (vacías o con engarce, colores)? Pon el coste por ranura.
- **Elementos de las piezas:** vuelve a leer el equipo con el modo lector y pulsa «Equipar todo». ¿Llegan los elementos de «Dominio/Resistencia de N elementos» sin marcarlos a mano?
- **Panel:** solo debe recogerse con Alt+Tab o Win+Tab, no con un clic fuera.

## 2. Overlay más compacto
Lo pidió el dueño: el panel aún se ve enredado para ser un overlay. Revisarlo pantalla por pantalla, con capturas antes y después:
- menos texto de ayuda a la vista;
- filas más bajas;
- todo con iconos del juego.

Skills: `ui-ux-design-system`, `frontend-ui-engineering`, `accessibility-audit`.

## 3. Revisión antes de publicar
Pasar `security-and-hardening`, `performance-optimization` y `code-review-and-quality` sobre todo lo de «Sin publicar», sobre todo:
- el worker de PowerShell del mercado;
- el lector de píxeles;
- el almacenamiento local.

Opcional: `constraint-driven-development` para dejar los requisitos escritos. Si se buscan skills nuevas en GitHub, proponer la lista al dueño antes de instalar nada.

## 4. Más adelante
- «Archiemblema – Patkilla el Caballero»: los nombres en dos líneas del Mercadillo no se reconocen.
- Mostrar la sublimación de las ofertas en la lista del escaneo.
- Sumar al optimizador el coste en kamas de rehacer engarces.
- Mejoras de varias piezas a la vez.
- Encantamientos en columnas, como Zenith.
- Guía de logros, modo de emergencia solo con el chat y traductor local.
- Publicar versión: solo cuando el dueño lo pida (`AGENTS.md` §6).
