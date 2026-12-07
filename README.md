# Elioscope

Aplicación de escritorio para Wakfu. Prepara conjuntos, calcula materiales, lleva el gasto en kamas y revisa el registro de combate.

## Instalar en Windows

[**↓ Descargar Elioscope para Windows x64**](https://github.com/kennentdva/Elioscope/releases/latest/download/Elioscope-Windows-x64-setup.exe)

1. Descarga `Elioscope-Windows-x64-setup.exe` y ejecútalo.
2. Completa la instalación y busca **Elioscope** en el menú Inicio.
3. Abre Wakfu. En Elioscope, entra en **Combate** para comprobar la lectura del registro local.

Si ya tienes Elioscope, pulsa **Buscar actualizaciones** en la barra superior. Cuando aparezca una versión, pulsa **Actualizar y reiniciar**. También puedes ejecutar el instalador enlazado arriba con la misma cuenta de Windows.

En [Publicaciones](https://github.com/kennentdva/Elioscope/releases) puedes consultar las versiones y sus notas.

## El orbe

Elioscope se abre como una bolita flotante. Haz clic en ella para ver las secciones en círculo (Combate, Constructor, Catálogo, Oficios, Libro y Diario) y elige una para abrir el panel. El orbe de la esquina del panel lo recoge de nuevo. Arrastra el orbe para moverlo: la próxima vez aparecerá en el mismo sitio. Un aro verde que late indica un combate en curso y un punto dorado, una actualización.

## Combate en vivo en Windows

Abre Elioscope y Wakfu en cualquier orden, desde Steam o desde Ankama Launcher. No hace falta configurar rutas. Elioscope vigila todas las carpetas donde puede escribir Wakfu y usa la que recibe líneas nuevas mientras juegas. Si tienes Steam y Ankama instalados a la vez, una carpeta solo se usa cuando Wakfu escribe en ella. Que el archivo exista o tenga una fecha reciente no basta. El contador empieza con los eventos nuevos y no importa peleas anteriores al abrirse. Si abres Elioscope en medio de un combate, relee ese combate desde su inicio, así que no pierdes a tus aliados ni el daño hecho hasta ese momento. Para revisar peleas anteriores usa la importación manual.

Si juegas en un solo monitor, pulsa **Combate → HUD compacto · 1 pantalla**. Para recuperar el panel principal, abre Elioscope desde la bandeja de Windows.

### Tamaño del HUD

Para cambiar el tamaño del HUD, arrastra su esquina inferior derecha. Al ensancharlo caben más hechizos en su fila y hasta 12 luchadores. Con doble clic en esa esquina, o con **Combate → HUD / OBS / Iconos → Tamaño automático**, vuelve a ajustarse a su contenido. En ese mismo panel puedes cambiar por separado el **Tamaño de letra** (80–180 %) y el **Tamaño de iconos** (80–200 %). El HUD siempre se mantiene dentro de la pantalla. Cuando su contenido crece, se amplía hacia la izquierda. La tira de hechizos se vacía al empezar otro combate.

En la barra superior del HUD, el botón **Aliados / Enemigos / Todos** elige qué luchadores aparecen en la lista. Los enemigos se marcan con un borde rojo. El contador grande y la barra de elementos siempre muestran el daño de tu equipo. Al pasar el ratón sobre un hechizo de la tira aparece su ficha encima del resto, sin mover nada.

Los personajes se muestran con la cara de su clase de la pantalla de creación de personaje, y los enemigos con la imagen del monstruo, también en **Objetivos golpeados**. Elioscope las toma de tu instalación de Wakfu (solo lectura) y de las imágenes públicas de Ankama. El log no dice el sexo del personaje: elígelo una vez en **Combate → HUD / OBS / Iconos → Tus personajes** (♂ / ♀), o al desplegar al personaje en el Recap.

### Qué muestra el HUD

- **Contador**: daño del turno o del combate. Debajo, **Dir** (hechizos lanzados), **Ind** (sangrados, venenos, glifos, balizas, pasivas) y **Ant.** (total del turno anterior).
- **Tarjeta del enemigo**: en combate, haz clic derecho sobre un enemigo en Wakfu y Elioscope la lee sola de una captura de la ventana: nivel, PdV, PA/PM, resistencias, a qué elemento es más débil y cuáles de tus hechizos son de ese elemento. Sus estados aparecen dentro de la tarjeta. Después de leerla, la vida baja con el daño que le hace tu equipo y las resistencias cambian con las líneas «-40 resistencia elemental» del registro; esos valores llevan «≈» porque el registro no incluye las curas al enemigo ni avisa cuando termina un debuff. Vuelve a leer la tarjeta para tener el valor exacto. Se puede desactivar en **Leer la tarjeta del enemigo con clic derecho**. El botón ▣ la lee a mano.
- **Estados y pasivas**: iconos con su nivel (Afiladura 140…); el nombre aparece al pasar el ratón. Si un estado tuyo termina, sale tachado unos segundos. Se ocultan con **Mostrar estados y pasivas en el HUD**.
- **Hechizos**: los últimos lanzados, en una fila.
- **Lista**: daño de aliados, enemigos o todos; quien no ha hecho daño no aparece.

La barra superior tiene **Turno/Combate**, **Aliados/Enemigos/Todos**, la vista (**Simple / Cómoda / Completa**; la Completa incluye las barras de daño), el diseño (**Compacto / Clásico**) y dos botones pequeños: ▣ tarjeta y ☰ Recap. El diseño **Clásico** es el de antes: Dir/Ind/Ant. en recuadros, estados con su nombre, dos filas de hechizos y todos los luchadores en la lista, aunque no hayan hecho daño. La primera vez, la ventana principal explica cada parte del HUD.

El HUD solo se muestra sobre Wakfu. Al cambiar de ventana con Alt+Tab (también a Discord o a la ventana de Elioscope) se oculta.

El daño indirecto que se produce después de tu turno (sangrados, venenos, glifos o balizas que golpean al inicio del turno enemigo) se suma al último turno del aliado que lo causó, así que también aparece en el modo **Turno**.

### En el Recap

- **Valor de cada hechizo**: su daño directo más el indirecto que el registro marca con su nombre (por ejemplo, los golpes de una baliza), y el daño medio de la 1.ª, 2.ª y 3.ª vez que lo lanzas en un turno, para ver combos que crecen al repetirse. El coste en PA no está en el registro, así que no se calcula daño por PA.
- **Pasivas y efectos**: cuántas veces se activó cada uno y cuánto daño hizo.
- **Sesión** y **Contra este grupo**: totales desde que abriste Elioscope y comparación con combates anteriores contra los mismos monstruos (mejor, media y récord).
- **Imagen**: copia un resumen del combate para pegarlo en Discord. Se crea en tu PC y no se sube a ningún sitio.
- **Objetivos golpeados**: bajo cada enemigo aparecen el nivel y las resistencias de su tarjeta, si la leíste en ese combate.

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

- **Constructor** · cambia **Nivel del conjunto** arriba y pulsa **Elegir equipo** para abrir el catálogo local de Wakfu. Busca una pieza por nombre o ID y pulsa **Equipar** para registrarla. **Verificar** habilita la pieza para optimizar después de comprobar sus condiciones en Wakfu. Fija las piezas que quieras conservar, pulsa **Optimizar conjunto** y abre **Comparar equipo**. **Guardar propuesta** conserva el resultado junto al set.
- **Oficios** · consulta recetas y calcula los materiales que te faltan.
- **Libro y Logs** · registra compras, ventas y gasto por conjunto.
- **Diario** · guarda solo cada combate que termina. Al empezar y al terminar cada combate Elioscope mira la esquina superior derecha de la ventana de Wakfu (captura desde fuera, sin mover el ratón): si está la torre de mazmorra, el combate cuenta como sala de mazmorra y lee la estasis del rombo. Las salas de una misma mazmorra forman una salida; los combates fuera de mazmorra quedan en «Combates sueltos». El nombre solo aparece al pasar el ratón por la torre, así que se lo dices una vez y después se reconoce por los monstruos. «Estudiar en Combate» abre la salida con todo el desglose (hechizos, turnos, estados, curas). El detalle se guarda comprimido (2–5 KB por combate) y **Borrar historial** elimina por periodo (última hora, día, semana, mes, todo), como en un navegador: el detalle, las salidas completas o la rotura. En «Equipo» cada personaje tiene dos barras: dorada, su parte del daño; turquesa, su progreso dentro del nivel, con la tabla de XP de los niveles 1–230 (methodwakfu, comprobada contra subidas reales del registro). Wakfu solo escribe el nivel al subir; si no ha subido aún, «Niv. ?» permite decirlo una vez y desde ahí se lleva la cuenta. También: XP ganada, niveles subidos, XP que falta y enemigos aproximados para subir. «Retos» lista los retos de la salida; en un reto fallado se ve de quién era el turno y qué hechizo acababa de lanzar (Wakfu no nombra al culpable; es el momento en que falló). «Rotura» guarda los objetos que rompes y el Polvo y las Esquirlas que salen; también aparece en la salida si rompes justo después. El botín es del grupo: el registro dice «Has recogido» sin nombrar al personaje. «Consumido» muestra los usos y las pérdidas que el registro vincula al combate. La ganancia neta estimada usa los precios del Libro o de un catálogo con precios para valorar el botín y los objetos descontados. Si faltan precios o cantidades, se muestran las cantidades registradas. «Grupo de la salida» incluye compañeros que aparecen en los avisos aunque no hayan atacado. El Diario suma los puntos positivos de ciudadanía por Devoción, incluidos los que se ganan fuera del combate.
- **Combate** · revisa hechizos, daño, curación y armadura a partir del archivo de Wakfu. Combate y Diario muestran la media de segundos devueltos de los turnos que se pudieron atribuir a cada personaje.

Elioscope es un proyecto comunitario independiente. Wakfu y sus recursos pertenecen a Ankama.

Para compilar o contribuir, consulta la [documentación técnica](CORE.md) y los [avisos de terceros](THIRD_PARTY_NOTICES.md).
