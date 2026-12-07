# Elioscope

Aplicación de escritorio para Wakfu. Prepara conjuntos, calcula materiales, lleva el gasto en kamas y revisa el registro de combate.

## Instalar en Windows

[**↓ Descargar Elioscope para Windows x64**](https://github.com/kennentdva/Elioscope/releases/latest/download/Elioscope-Windows-x64-setup.exe)

1. Descarga `Elioscope-Windows-x64-setup.exe` y ejecútalo.
2. Completa la instalación y busca **Elioscope** en el menú Inicio.
3. Abre Wakfu. En Elioscope, entra en **Combate** para comprobar la lectura del registro local.

Si ya tienes Elioscope, pulsa **Buscar actualizaciones** en la barra superior. Cuando aparezca una versión, pulsa **Actualizar y reiniciar**. También puedes ejecutar el instalador enlazado arriba con la misma cuenta de Windows.

En [Publicaciones](https://github.com/kennentdva/Elioscope/releases) puedes consultar las versiones y sus notas.

## Combate en vivo en Windows

Abre Elioscope y Wakfu en cualquier orden, desde Steam o desde Ankama Launcher. No hace falta configurar rutas. Elioscope vigila todas las carpetas donde puede escribir Wakfu y usa la que recibe líneas nuevas mientras juegas. Si tienes Steam y Ankama instalados a la vez, una carpeta solo se usa cuando Wakfu escribe en ella. Que el archivo exista o tenga una fecha reciente no basta. El contador empieza con los eventos nuevos y no importa peleas anteriores al abrirse. Para revisar peleas anteriores usa la importación manual.

Si juegas en un solo monitor, pulsa **Combate → HUD compacto · 1 pantalla**. Para recuperar el panel principal, abre Elioscope desde la bandeja de Windows.

### Tamaño del HUD

Para cambiar el tamaño del HUD, arrastra su esquina inferior derecha. Al ensancharlo caben más hechizos, en dos filas, y hasta 12 luchadores. Con doble clic en esa esquina, o con **Combate → HUD / OBS / Iconos → Tamaño automático**, vuelve a ajustarse a su contenido. En ese mismo panel puedes cambiar por separado el **Tamaño de letra** (80–180 %) y el **Tamaño de iconos** (80–200 %). El HUD siempre se mantiene dentro de la pantalla. Cuando su contenido crece, se amplía hacia la izquierda. La tira de hechizos se vacía al empezar otro combate.

En la barra superior del HUD, el botón **Aliados / Enemigos / Todos** elige qué luchadores aparecen en la lista. Los enemigos se marcan con un borde rojo. El contador grande y la barra de elementos siempre muestran el daño de tu equipo. Al pasar el ratón sobre un hechizo de la tira aparece su ficha encima del resto, sin mover nada.

Los personajes se muestran con la cara de su clase de la pantalla de creación de personaje, y los enemigos con la imagen del monstruo, también en **Objetivos golpeados**. Elioscope las toma de tu instalación de Wakfu (solo lectura) y de las imágenes públicas de Ankama. El log no dice el sexo del personaje, así que se usa el primer retrato de cada clase.

El daño indirecto que se produce después de tu turno (sangrados, venenos, glifos o balizas que golpean al inicio del turno enemigo) se suma al último turno del aliado que lo causó, así que también aparece en el modo **Turno**.

### Qué indica el estado de lectura

El indicador de **Combate** y una nota en el HUD muestran el estado de la lectura:

| Estado | Qué ocurre | Qué hacer |
| --- | --- | --- |
| **Buscando Wakfu** | No hay ningún registro de Wakfu en las carpetas conocidas. | Abre Wakfu y entra con tu personaje. |
| **Registro sin datos nuevos** | Se encontró un registro, pero no ha recibido líneas desde que abriste Elioscope. Si Wakfu está abierto, Elioscope sigue buscando la carpeta correcta. | Nada. Juega con normalidad. |
| **Llegan líneas · sin combate** | Wakfu escribe, pero aún no hay eventos de combate reconocidos. | Entra en un combate. |
| **Recibiendo combate** | El contador suma los golpes. | Nada. |
| **Error de lectura** | El archivo existe, pero Windows no deja leerlo. | Reinicia Wakfu o elige la carpeta a mano. |

Mientras la lectura no esté en **Recibiendo combate**, el HUD se mantiene visible sobre Wakfu con la nota de estado, aunque esté activado **Ocultar sin combate**. Cuando ya hay combate, el HUD se oculta fuera de las peleas según el tiempo configurado. El HUD reconoce la ventana de Wakfu por el ejecutable del juego o por el título de la ventana.

### Sigue en cero después de un golpe

Elioscope busca sola. Si Wakfu está abierto y ninguna carpeta conocida recibe datos, hace una búsqueda amplia en segundo plano en AppData, la carpeta del usuario, Steam y la instalación del juego. Repite la búsqueda cada 2 minutos mientras siga sin datos y usa la carpeta donde Wakfu escribe. Solo mira nombres de carpetas y archivos.

Si después de unos minutos sigue en cero, pulsa **Combate → Ubicación del registro → Copiar diagnóstico** y envía el informe. Contiene conteos, tipos de carpeta y estados, sin nombres, rutas ni contenido del chat. Si conoces la carpeta de registros, puedes pegarla en **Combate → Ubicación del registro → Usar esta ubicación**. Con **Volver a detección automática** se olvida esa carpeta.

## Sistemas compatibles

| Sistema | Estado |
| --- | --- |
| **Windows x64** | Instalador por usuario. El cliente incluye el lector de registros y el OCR bajo demanda de Windows. |
| **macOS** | Pendiente de adaptar el acceso al registro y el OCR, compilar y probar el cliente. |
| **Linux** | Pendiente de adaptar el acceso al registro y el OCR, compilar y probar el cliente. |

## Qué puedes hacer

- **Constructor** · guarda conjuntos y planifica compras con tu inventario.
- **Oficios** · consulta recetas y calcula los materiales que te faltan.
- **Libro y Logs** · registra compras, ventas y gasto por conjunto.
- **Combate** · revisa hechizos, daño, curación y armadura a partir del archivo de Wakfu.

Elioscope es un proyecto comunitario independiente. Wakfu y sus recursos pertenecen a Ankama.

Para compilar o contribuir, consulta la [documentación técnica](CORE.md) y los [avisos de terceros](THIRD_PARTY_NOTICES.md).
