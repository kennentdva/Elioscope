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

### Qué indica el estado de lectura

El indicador de **Combate** y una nota en el HUD muestran el estado de la lectura:

| Estado | Qué ocurre | Qué hacer |
| --- | --- | --- |
| **Buscando Wakfu** | No hay ningún registro de Wakfu en las carpetas conocidas. | Abre Wakfu y entra con tu personaje. |
| **Registro sin datos nuevos** | Se encontró un registro, pero no ha recibido líneas desde que abriste Elioscope. | Escribe algo en el chat o da un golpe. |
| **Llegan líneas · sin combate** | Wakfu escribe, pero aún no hay eventos de combate reconocidos. | Entra en un combate. |
| **Recibiendo combate** | El contador suma los golpes. | Nada. |
| **Error de lectura** | El archivo existe, pero Windows no deja leerlo. | Reinicia Wakfu o elige la carpeta a mano. |

Mientras la lectura no esté en **Recibiendo combate**, el HUD se mantiene visible sobre Wakfu con la nota de estado, aunque esté activado **Ocultar sin combate**. Cuando ya hay combate, el HUD se oculta fuera de las peleas según el tiempo configurado. El HUD reconoce la ventana de Wakfu por el ejecutable del juego o por el título de la ventana.

### Sigue en cero después de un golpe

1. Mira el estado de lectura. Si dice **Registro sin datos nuevos** después de escribir en el chat, Wakfu está escribiendo en una carpeta que Elioscope no conoce.
2. En Wakfu, abre **Opciones → Carpeta del juego → Abrir la carpeta de logs** y busca la carpeta que contiene `wakfu_chat.log` o `wakfu.log`. [Guía de Ankama](https://support.ankama.com/hc/es/articles/17045319145361--WAKFU-Problemas-con-el-funcionamiento-del-juego-WAKFU)
3. Copia la ruta desde la barra de direcciones del Explorador. En **Combate → Ubicación del registro**, pégala y pulsa **Usar esta ubicación**. Si esa carpeta deja de recibir datos y otra instalación sí escribe, Elioscope cambia a la que escribe y muestra un aviso. Con **Volver a detección automática** se olvida la carpeta elegida.
4. Si sigue sin funcionar, pulsa **Copiar diagnóstico** y pega el informe en tu conversación de soporte. El informe incluye el estado de lectura, el tipo de cada carpeta (Steam, Ankama, elegida a mano), el estado de cada archivo y los conteos de líneas. No incluye nombres, rutas ni contenido del chat.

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
