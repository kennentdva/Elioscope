# Cambios

Las notas de cada versión anterior están en [Publicaciones](https://github.com/kennentdva/Elioscope/releases).

## Sin publicar

### Oficios
- **Niveles de oficio al día solos:** cuando Wakfu escribe «Peletero: … +1 nivel», Elioscope sube ese oficio en Oficios (una vez por subida). Solo mueve los oficios que ya apuntaste, porque el registro dice cuánto subes, no tu nivel.
- **¿Qué fabrico con lo farmeado?** La sesión de farmeo muestra qué recetas puedes hacer ya con lo que recogiste (y cuántas kamas dejan si tienes precios), con un botón a Oficios.

## 0.1.16

### Guía
- Sección nueva **¿Qué hago ahora?**: con tu build activa, tu inventario y tu diario te dice en orden qué hacer (equipo que falta o se quedó atrás, puntos sin repartir, baraja, el próximo tramo de equipo, oficios y recetas que dan kamas), con un botón que te lleva al sitio.

### Farmeo
- **Sesión de farmeo** (Combate): kamas netas y por hora, combates, XP de personajes y oficios con «sube en ~X», y lo más recogido. Se reinicia sola tras 30 min sin actividad.
- **Farmeo en el HUD:** fuera de combate, el HUD sobre Wakfu muestra kamas/h, XP/h y cuándo subes de nivel.

### Oficios
- **Recetas rentables:** coste, valor y ganancia por tanda con tus precios; orden por «Más XP» o «Más kamas».
- **Valor del stock** y precio editable por recurso.

### Mercadillo
- La pestaña **Buscar** se lee bien: nombres largos, columna «Niv.» (distingue objetos con el mismo nombre), sin filas falsas.
- **Guardar precios:** las ofertas leídas pasan a ser tus precios en Oficios.

### Modo lector
- Botón propio en la barra superior, siempre a la vista; se ilumina mientras está encendido.
- Un recuadro brillante rodea en el juego lo que se acaba de leer (verde si lo reconoce, ámbar si no), y un aviso en el HUD dice qué fue («✓ Leído: La zarpa · 4 engarces»).
- Más rápido: lee tras 250 ms quieto, reintenta si el recuadro del juego aún no se había abierto, y la primera lectura ya no sale vacía.

## 0.1.15

### Combate
- **Reinicio en mitad de un combate:** Elioscope vuelve a leer el combate desde su inicio, aunque Wakfu haya cortado `wakfu.log` en medio. Antes perdía el principio porque descartaba las líneas pendientes por encima de 512.
- **Hechizo × turno:** cuadrícula por luchador con el daño de cada hechizo en cada turno; el turno en que más pegó va recuadrado.
- **Golpes al cerrar el turno:** las explosiones que llegan justo después de pasar turno (Detonación, bombas) llevan el nombre del hechizo y no «Efectos / DoT».

### Diario
- **Mazmorras:** el cofre del jefe confirma la mazmorra y le da nombre, y las salas anteriores pasan a esa misma salida. Desde la 1.93 el cofre tiene un límite por cuenta; por eso Elioscope aprende los monstruos de cada mazmorra y la reconoce después aunque no haya cofre.
- **Historial:** gráfico por personaje del daño por turno o por combate, con comparación de tus últimos 5 combates frente a los 5 anteriores.
- **Botín:** las fichas, las esquirlas de romper objetos y los cofres muestran un icono genérico, porque Ankama no publica los originales.

### Constructor
- **Lista de builds:** todas las filas del mismo tamaño, con retrato de la clase, estadísticas, compo sugerida y comparación entre dos builds.
- **Modo lector:** lee del juego los recuadros de hechizo y de pieza, con sus engarces. **Equipar todo** pone de una vez las piezas leídas.
- El orbe avisa con ✓ cuando reconoce lo leído y con ? cuando ve un recuadro de objeto que no reconoce. Lo que no reconoce se puede consultar en Equipo › Leído del juego.
- **Compo según tu grupo:** la compo sugerida marca las clases con las que juegas a menudo.
- **Borrar builds:** cada fila tiene una papelera (dos clics para confirmar). La última build no se puede borrar, y las compras del Libro se conservan.
- **Nueva build:** las clases muestran el retrato de tu instalación de Wakfu y los roles llevan su icono del juego.
- **De dónde sale el dominio:** un dominio negativo de una pieza se muestra como «−120» en vez de «+-120».

### Seguridad
- El servidor local del HUD solo responde a tu propio equipo (defensa contra el DNS rebinding), y el combate en directo ya no es legible desde otras webs.
- La ventana principal lleva una política de seguridad de contenido (CSP).
- `serde_json` 1.0.157 corrige un desbordamiento de pila con JSON malicioso.

### Interfaz
- Animaciones cortas y coherentes en vistas, botones y listas, que se apagan si Windows tiene activado «reducir movimiento».
