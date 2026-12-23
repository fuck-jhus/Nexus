# Publicar una versión nueva de Nexus

Nexus busca actualizaciones en las *Releases* de **github.com/fuck-jhus/Nexus**.
Si cambias el usuario o el nombre del repositorio, cámbialo en dos lugares:
`electron/update-config.cjs` y `build.publish` en `package.json` (hay un test que comprueba que coincidan).

## Antes de la primera vez

1. Crea el repositorio **Nexus** en GitHub como **público**. Con un repositorio privado, Nexus no puede ver las versiones sin una clave.
2. Crea una clave en GitHub: *Settings → Developer settings → Personal access tokens → Fine-grained*.
   Dale acceso solo al repositorio Nexus, con el permiso **Contents: Read and write**.

## Cada versión

1. Sube el número en `package.json` (por ejemplo `"version": "2.5.0"`). Nexus solo avisa si el número es mayor que el instalado.
2. En PowerShell, dentro de `F:\VNC\nexo-vnc-2`:

   ```powershell
   $env:GH_TOKEN = "tu_clave"
   npm run release
   ```

   Esto compila y crea la release `v2.5.0` en GitHub con los archivos ya subidos.

### O a mano, desde la web de GitHub

Ejecuta `npm run package` y crea una release nueva con la etiqueta **v2.5.0** (con la "v"). Adjunta estos 4 archivos de la carpeta `release`:

| Archivo | Para qué sirve |
| --- | --- |
| `Nexus-2.5.0-Setup.exe` | El instalador |
| `Nexus-2.5.0-Setup.exe.blockmap` | Hace que la descarga solo baje lo que cambió |
| `latest.yml` | Lo que lee Nexus para saber que hay versión nueva. **Sin este archivo no detecta nada.** |
| `Nexus-2.5.0-Portable.exe` | Para quienes usan la versión Portable |

Lo que escribas en la descripción de la release aparece en Nexus como **Novedades**. Escribe cada cambio en una línea que empiece con `-`.

## Qué ve quien usa Nexus

- **Versión instalada (Setup):** unos segundos después de abrir Nexus, y luego cada 6 horas, aparece arriba el aviso "Nexus 2.5.0 disponible". Al pulsar **Descargar e instalar**, la descarga muestra la velocidad y el tiempo restante. Después aparece **Reiniciar y actualizar**. Si no se reinicia en ese momento, la actualización se instala al cerrar Nexus.
- **Versión Portable:** muestra el mismo aviso con el botón **Descargar la nueva versión**, que abre el archivo Portable en GitHub. Hay que reemplazar el .exe a mano. Los equipos y ajustes se mantienen.
- La búsqueda automática se puede apagar en *Personalizar → Actualizaciones*. Ahí también está el botón **Buscar actualizaciones**.
