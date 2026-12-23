<p align="center"><img src="docs/logo.png" width="112" alt="Logo de Nexus"></p>

# Nexus

Cliente SSH, SFTP y VNC para Windows, pensado para administrar tus servidores.

**[Descargar la última versión](https://github.com/fuck-jhus/Nexus/releases/latest)**: `Nexus-x.y.z-Setup.exe` (instalador, se actualiza solo) o `Nexus-x.y.z-Portable.exe` (sin instalar).

![Equipos](docs/nexus-equipos.png)
![Terminal SSH](docs/nexus-terminal.png)
![Archivos SFTP](docs/nexus-sftp.png)

Cliente VNC y SSH para Windows, pensado para administrar un VPS (por ejemplo Contabo): terminal SSH con llavero y archivos SFTP, y la consola VNC del proveedor para cuando SSH no funciona.

## Qué hace

- **Pegar como siempre:** copias en tu PC y pegas en la consola con **Ctrl+V** (también Shift+Insert o el botón *Pegar*). El texto se escribe tecla a tecla según el teclado del servidor, porque las consolas de hipervisor no tienen portapapeles. Cada salto de línea pulsa Enter. **Esc** cancela un pegado largo.
- **Conexión con diagnóstico:** al conectar ves cada etapa (red, servidor VNC, inicio de sesión). Si algo falla, la app analiza el puerto y te dice el motivo: puerto cerrado, IP sin respuesta, puerto que es SSH o web, servidor que cierra la conexión, contraseña incorrecta, etc. El botón **Probar** del formulario hace el mismo análisis sin conectar.
- **Animaciones suaves:** la conexión avanza por pasos con una barra, al pegar ves el progreso y un aviso de «Pegado», al copiar en la terminal aparece «Copiado», y las listas muestran marcadores mientras cargan. Todo usa transiciones cortas que no cargan el PC; se apagan en *Personalizar → Animaciones* y respetan la opción de Windows de reducir animaciones.
- **Personalización:** 7 temas, tamaño ajustado o real, imagen nítida o suavizada, cursor, color de fondo, margen, calidad y compresión, y pausa entre teclas al pegar.
- **Equipos guardados** con grupos, favoritos, búsqueda y pestañas. La contraseña VNC es opcional y, si la guardas, se cifra con la protección de Windows.

VNC transmite una imagen de la pantalla: no se puede cambiar la fuente ni los colores del texto de Linux. Para eso está la terminal SSH.

## SSH, llavero y SFTP

- **Terminal SSH:** en *Nuevo equipo* elige *Terminal SSH*, escribe IP, puerto y usuario. Fuente, tamaño, interlineado, 11 esquemas de color, cursor y historial se ajustan en *Personalizar*. Ctrl+V pega, Ctrl+C copia si hay texto seleccionado (si no, envía Ctrl+C al servidor), Ctrl+Shift+C/V siempre copian y pegan, y el clic derecho copia o pega.
- **Inicio de sesión:** contraseña, clave del llavero o el agente de Windows (OpenSSH o Pageant, se elige en *Personalizar*). Lo que no esté guardado se pide al conectar y queda en memoria hasta cerrar la app.
- **Instalar en servidor:** desde el llavero, Nexus entra al VPS con tu contraseña, añade la clave a `~/.ssh/authorized_keys` sin tocar las demás, comprueba que funciona y, si quieres, cambia el equipo para que entre con la clave.
- **Llavero:** genera claves (Ed25519, RSA 4096, ECDSA) o importa las tuyas (OpenSSH, PEM o PuTTY .ppk v2/v3), con o sin frase de paso. *Copiar pública* te da la línea para `~/.ssh/authorized_keys`. Todo se cifra con tu usuario de Windows.
- **Huella del servidor:** la primera vez te muestra la huella SHA256 para confirmarla. Si un día cambia (reinstalaste el VPS o alguien intercepta), te avisa en rojo antes de enviar nada.
- **Archivos SFTP:** botón *SFTP* en la pestaña o clic derecho en el equipo. Navegar, subir (botón o arrastrando archivos), descargar, crear carpetas, renombrar y borrar.
- **Saltar por otro servidor (jump host):** en el equipo elige *Saltar por* y Nexus entra primero a ese servidor y desde él al destino. Sirve también para el túnel VNC.
- **Reenvío de puertos** (*Puertos* en la barra lateral): reglas locales (un puerto de tu PC hacia un servicio del VPS), remotas (un puerto del VPS hacia tu PC) y dinámicas (proxy SOCKS5). Se inician y detienen con un clic, muestran las conexiones activas y pueden arrancar al abrir Nexus.
- **Snippets:** comandos guardados que se escriben en la terminal activa con un clic, desde su página o desde el botón *Snippets* de la pestaña.
- **Pantalla dividida:** hasta 4 terminales por pestaña, a la derecha o abajo.
- **Monitor de recursos** (estilo MobaXterm): bajo la terminal, CPU, RAM, swap, disco, red, carga y tiempo encendido del servidor Linux, cada 3 segundos. Se desactiva en *Personalizar*.
- **SFTP con dos paneles:** tu PC a la izquierda y el servidor a la derecha. Arrastra archivos de un lado a otro, o usa doble clic.
- **VNC por túnel SSH:** en un equipo VNC marca *Conectar por túnel SSH*. El VNC viaja cifrado dentro de SSH, útil cuando el servidor VNC solo escucha en `127.0.0.1`.

## Seguridad

Todo está en la página **Seguridad** de la barra lateral.

- **Bloqueo con PIN:** activa el interruptor y elige un PIN. Nexus se bloquea al abrirlo, al bloquear Windows o suspender el PC, y tras los minutos sin uso que elijas. Las sesiones siguen abiertas detrás. Tras 5 intentos fallidos hay que esperar. Si olvidas el PIN, borra `lock.json` de la carpeta de datos (no se pierde nada más).
- **Revisión de servidores:** pulsa *Revisar* en un equipo SSH (o el escudo de la barra de la terminal). Solo lee la configuración y muestra una nota de 0 a 100 con cada problema: root con contraseña, contraseñas activadas, firewall, fail2ban, actualizaciones, reinicio pendiente, puertos abiertos y usuarios con UID 0. Cada problema trae un botón que escribe el arreglo en una terminal para que veas cada paso (*Ver qué hará* muestra el script). Apagar las contraseñas solo se ofrece cuando el equipo ya entra con clave, para no quedarte fuera; si aún usa contraseña, te lleva al llavero para *Instalar en servidor* primero.
- **Respaldo cifrado:** *Exportar* guarda un archivo `.nexo` con equipos, contraseñas, claves, snippets y reglas, cifrado con AES-256-GCM y la contraseña que elijas. *Importar* lo restaura en otro PC.
- **Pegado seguro:** antes de pegar varias líneas o comandos peligrosos (`rm -rf /`, `mkfs`, `dd` a un disco, `curl … | sh`, etc.) en la terminal, Nexus pide confirmación.
- **Historial de conexiones:** cada conexión, fallo y cambio de huella del servidor queda anotado (los últimos 500). Filtra por *Fallos* o *Huellas*.

## Teclado del servidor

En cada equipo eliges el teclado que usa el servidor (no el de tu PC): inglés EE. UU., español de España o de Latinoamérica, alemán o francés. Si al pegar salen símbolos cambiados, revisa esta opción. Si la consola se come letras, sube la pausa entre teclas en *Personalizar*.

## Datos

Equipos y ajustes se guardan en la carpeta de datos de Nexus dentro de `%APPDATA%` (si ya usabas «Nexus VNC», sigue usando esa misma carpeta) (`profiles.json`, `settings.json`, y para SSH `keys.json`, `known_hosts.json`, `snippets.json`, `forwards.json`, `history.json` y `lock.json`). Es la misma carpeta y el mismo formato que la versión 1.x, así que tus equipos guardados aparecen solos. Puedes usar otra carpeta con `--data-directory="D:\ruta"`.

## Desarrollo

```powershell
npm install
npm run build
npm start          # abre la app
npm test           # pruebas unitarias y de conexión
npm run package    # crea el portable y el instalador en release/
```

`npm run test:e2e` abre la app completa contra un servidor VNC real (x11vnc) y un OpenSSH real, y comprueba conexión, contraseñas, Ctrl+V en VNC y en la terminal, huella, SFTP, llavero, túnel y temas. Solo funciona en Linux (como root) con Xvfb, x11vnc, xterm y sshd.

## Licencia

MIT. Consulta [LICENSE](LICENSE).
