# Elioscope

Aplicación de escritorio para Wakfu. Prepara conjuntos, calcula materiales, lleva el gasto en kamas y revisa el registro de combate.

## Instalar en Windows

[**↓ Descargar Elioscope para Windows x64**](https://github.com/kennentdva/Elioscope/releases/latest/download/Elioscope-Windows-x64-setup.exe)

1. Descarga `Elioscope-Windows-x64-setup.exe` y ejecútalo.
2. Completa la instalación y busca **Elioscope** en el menú Inicio.
3. Abre Wakfu. En Elioscope, entra en **Combate** para comprobar la lectura del registro local.

En Windows, Elioscope busca los registros automáticamente en las carpetas conocidas del launcher. Puedes abrir Elioscope antes que Wakfu. Si sigue en **Esperando Wakfu** o el contador no cambia tras un golpe, abre **Opciones → Carpeta del juego → Abrir la carpeta de logs** en la instancia de Wakfu que estás jugando. Pega esa ruta en **Combate → Ubicación del registro → Usar esta ubicación**. La app recordará la ruta.

Si juegas en un solo monitor, pulsa **HUD compacto · 1 pantalla** en **Combate**. El panel principal se oculta en la bandeja de Windows y queda el contador sobre Wakfu. El contador empieza con los eventos nuevos. Puedes abrir el historial anterior mediante la importación manual.

El enlace descarga el instalador de la última versión publicada. Si GitHub indica que aún no hay una disponible, consulta el estado en [Publicaciones](https://github.com/kennentdva/Elioscope/releases). Allí también están las versiones anteriores y sus notas.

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
