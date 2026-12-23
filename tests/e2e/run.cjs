// End-to-end: real Electron app against a real x11vnc server (Linux + Xvfb).
const { _electron: electron } = require("playwright");
const { spawn, execSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert");
const { startServer } = require("../vnc-server.cjs");
const { startSsh } = require("../ssh-server.cjs");

const root = path.resolve(__dirname, "../..");
const shots = path.join(root, "test-results");
fs.mkdirSync(shots, { recursive: true });
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log("ok  ", name);
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
    await global.failShot?.(name);
    console.log("FAIL", name, "\n     ", e.message.split("\n")[0]);
  }
};

(async () => {
  const appDisplay = spawn("Xvfb", [":89", "-screen", "0", "1400x900x24"], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 600));
  const vnc = await startServer({ display: 92, port: 5992, password: "nexo123" });
  const sshd = await startSsh({ port: 2299 });
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "nexo-e2e-"));
  // A tidy fake home so the "Este PC" pane of SFTP shows sample files.
  const home = path.join(data, "home");
  for (const d of ["Documentos", "Descargas", "Escritorio", "proyectos/web"]) fs.mkdirSync(path.join(home, d), { recursive: true });
  fs.writeFileSync(path.join(home, "backup-db.sql"), "-- dump\n".repeat(4000));
  fs.writeFileSync(path.join(home, "nginx.conf"), "server { listen 80; }\n");
  fs.writeFileSync(path.join(home, "notas.txt"), "hola\n");
  const app = await electron.launch({
    args: [root, `--data-directory=${data}`, "--no-sandbox", "--password-store=basic"],
    env: { ...process.env, DISPLAY: ":89", HOME: home },
  });
  // Linux CI has no keyring: let the test build use Electron's plain-text backend (never done by the app itself).
  await app.evaluate(({ safeStorage }) => safeStorage.setUsePlainTextEncryption?.(true)).catch(() => {});
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1280, height: 800 }).catch(() => {});
  page.on("pageerror", (e) => results.push({ name: "pageerror", ok: false, error: e.message }));
  // A short pause lets entrance animations finish, so the pictures are not caught mid-fade.
  const shot = async (n) => (await page.waitForTimeout(450), page.screenshot({ path: path.join(shots, n) }));
  global.failShot = (name) => shot(`fallo-${name.replace(/\W+/g, "-")}.png`).catch(() => {});

  try {
    await check("home loads", async () => {
      await page.getByLabel("Buscar o conectar").waitFor({ timeout: 15000 });
      await shot("01-inicio.png");
    });

    await check("closed port explains the failure", async () => {
      await page.getByLabel("Buscar o conectar").fill("127.0.0.1:5999");
      await page.locator(".omni").getByRole("button", { name: /Conectar/ }).click();
      await page.getByText(/rechazó la conexión/).first().waitFor({ timeout: 15000 });
      await shot("02-fallo.png");
      await page.locator(".tab .close").first().click();
    });

    await check("new host form with probe", async () => {
      await page.getByRole("button", { name: "Nuevo equipo" }).first().click();
      await page.getByPlaceholder(/IP o nombre/).fill("127.0.0.1");
      await page.locator(".form input[inputmode=numeric]").fill(String(vnc.port));
      await page.getByPlaceholder("Opcional").first().fill("Servidor de prueba");
      await page.getByRole("button", { name: "Probar" }).click();
      await page.getByText("El servidor VNC responde correctamente.").waitFor({ timeout: 10000 });
      await shot("03-formulario.png");
    });

    await check("asks for the VNC password and connects", async () => {
      await page.getByRole("button", { name: "Guardar y conectar" }).click();
      await page.getByText("El servidor pide la contraseña VNC").waitFor({ timeout: 15000 });
      await shot("04-contrasena.png");
      await page.locator(".connect-card input[type=password]").fill("nexo123");
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.locator(".statusbar").getByText("Conectado").waitFor({ timeout: 15000 });
      await page.waitForTimeout(1500);
      await shot("05-consola.png");
    });

    await check("Ctrl+V pastes the PC clipboard into the console", async () => {
      const text = "echo 'Hola' | grep -i \"hola\" && ls ~/";
      await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), text);
      await page.locator(".screen canvas").first().click();
      await page.keyboard.press("Control+v");
      await page.waitForTimeout(3000);
      await page.keyboard.press("Enter"); // the terminal hands lines to the reader on Enter
      await page.waitForTimeout(500);
      const typed = vnc.typed();
      assert.ok(typed.includes(text), `typed: ${JSON.stringify(typed)}`);
    });

    await check("multi-line paste presses Enter between lines", async () => {
      await app.evaluate(({ clipboard }) => clipboard.writeText("\nlinea uno\nlinea dos\n"));
      await page.keyboard.press("Shift+Insert");
      await page.waitForTimeout(3000);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(500);
      assert.ok(vnc.typed().includes("linea uno\nlinea dos\n"), JSON.stringify(vnc.typed()));
    });

    await check("normal typing still works", async () => {
      await page.keyboard.type("abc XYZ");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(800);
      assert.ok(vnc.typed().includes("abc XYZ"), JSON.stringify(vnc.typed()));
    });

    await check("settings panel changes theme live", async () => {
      await page.locator(".tabs").getByTitle("Personalizar").click();
      await page.getByTitle("Oscuro", { exact: true }).click();
      await page.getByRole("button", { name: "Tamaño real" }).click();
      await page.waitForTimeout(500);
      const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg"));
      assert.equal(bg.trim(), "#1c1c1e");
      await shot("06-personalizar.png");
      await page.getByTitle("Claro", { exact: true }).click();
      await page.getByRole("button", { name: "Ajustar", exact: true }).click();
      await page.locator(".panel .icon").click();
    });

    const vault = await app.evaluate(({ safeStorage }) => safeStorage.isEncryptionAvailable());
    if (!vault) console.log("skip saved password reconnects without asking (sin cifrado del sistema en este entorno)");
    else await check("saved password reconnects without asking", async () => {
      await page.locator(".tab .close").first().click();
      await page.locator(".host-row2", { hasText: "Servidor de prueba" }).dblclick();
      await page.locator(".statusbar").getByText("Conectado").waitFor({ timeout: 15000 });
    });

    await check("home with saved hosts", async () => {
      await page.getByRole("button", { name: "Equipos" }).click();
      await shot("07-equipos.png");
    });

    const term = () => page.locator(".session:not(.away) .term-group .term-pane .xterm-rows").first().innerText();
    const waitTerm = async (re, timeout = 10000) => {
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        if (re.test(await term().catch(() => ""))) return;
        await page.waitForTimeout(200);
      }
      throw new Error(`terminal sin ${re}: ${JSON.stringify((await term().catch(() => "")).slice(-300))}`);
    };

    await check("new SSH host asks to trust the fingerprint", async () => {
      await page.getByRole("button", { name: "Nuevo equipo" }).first().click();
      await page.getByRole("button", { name: "Terminal SSH" }).click();
      await page.getByPlaceholder(/IP o nombre/).fill("127.0.0.1");
      await page.getByLabel("Puerto", { exact: true }).fill(String(sshd.port));
      await page.getByPlaceholder("Opcional").first().fill("VPS de prueba");
      await page.getByLabel("Usuario", { exact: true }).fill(sshd.user);
      await shot("20-ssh-formulario.png"); // password left empty: asked at connect (no OS vault on Linux)
      await page.getByRole("button", { name: "Guardar y conectar" }).click();
      await page.getByText("¿Confías en este servidor?").waitFor({ timeout: 15000 });
      await page.getByText(sshd.hostFingerprint).waitFor();
      await page.waitForTimeout(400);
      await shot("21-huella.png");
      await page.getByRole("button", { name: "Confiar y conectar" }).click();
      const ask = page.locator(`input[aria-label="Contraseña de ${sshd.user}@127.0.0.1:${sshd.port}"]`);
      await ask.waitFor({ timeout: 15000 });
      await ask.fill(sshd.password);
      await shot("21b-contrasena-ssh.png");
      await page.getByRole("button", { name: "Continuar" }).click();
      await page.locator(".statusbar").getByText("Conectado").waitFor({ timeout: 15000 });
    });

    await check("SSH terminal runs commands", async () => {
      await page.locator(".session:not(.away) .term-group .xterm").first().click();
      await page.keyboard.type("echo hola-$((40+2))");
      await page.keyboard.press("Enter");
      await waitTerm(/hola-42/);
    });

    await check("detects the server system for its icon", async () => {
      await page.locator(".host-row", { hasText: "VPS de prueba" }).locator(".avatar.os").waitFor({ timeout: 15000 });
      const title = await page.locator(".host-row", { hasText: "VPS de prueba" }).locator(".avatar").getAttribute("title");
      assert.ok(title && title.length > 1, `title: ${title}`);
    });

    await check("Ctrl+V pastes into the SSH terminal", async () => {
      await app.evaluate(({ clipboard }) => clipboard.writeText("echo pegado-$((6*7)) | tr a-z A-Z"));
      await page.keyboard.press("Control+v");
      await page.keyboard.press("Enter");
      await waitTerm(/PEGADO-42/);
      await page.keyboard.type("ls -la ~ && uname -a");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(800);
      await shot("22-terminal.png");
    });

    await check("SFTP lists and uploads files", async () => {
      const local = path.join(data, "subida-prueba.txt");
      fs.writeFileSync(local, "hola desde el PC\n");
      const mocked = await app.evaluate(({ dialog }, p) => {
        const fake = async () => ({ canceled: false, filePaths: [p] });
        try { dialog.showOpenDialog = fake; } catch {}
        if (dialog.showOpenDialog !== fake) Object.defineProperty(dialog, "showOpenDialog", { value: fake, configurable: true, writable: true });
        return dialog.showOpenDialog === fake;
      }, local);
      assert.ok(mocked);
      await page.getByRole("button", { name: /SFTP/ }).first().click();
      await page.locator(".session:not(.away)").getByText(".ssh", { exact: true }).first().waitFor({ timeout: 15000 });
      await page.getByRole("button", { name: /Subir/ }).last().click();
      await page.locator(".session:not(.away)").getByText("subida-prueba.txt", { exact: true }).first().waitFor({ timeout: 15000 });
      assert.equal(fs.readFileSync(path.join(sshd.home, "subida-prueba.txt"), "utf8"), "hola desde el PC\n");
      await page.waitForTimeout(500);
      await shot("23-sftp.png");
    });

    await check("keychain generates a key", async () => {
      await page.getByRole("button", { name: "Llavero", exact: true }).click();
      await page.getByRole("button", { name: "Generar clave" }).click();
      await page.getByPlaceholder("Por ejemplo: Portátil").fill("Portátil");
      await page.locator(".modal button.primary").click();
      await page.locator(".list-row", { hasText: "Portátil" }).waitFor({ timeout: 15000 });
      await shot("24-llavero.png");
    });

    await check("keychain installs the key on the server", async () => {
      await page.locator(".list-row", { hasText: "Portátil" }).getByRole("button", { name: /Instalar en servidor/ }).click();
      await page.getByLabel("Servidor", { exact: true }).waitFor();
      await page.waitForTimeout(300);
      await shot("36-instalar-clave.png");
      await page.locator(".modal button.primary").click();
      await page.locator(".modal").getByText(/Clave instalada y probada en VPS de prueba/).waitFor({ timeout: 20000 });
      const auth = fs.readFileSync(path.join(sshd.home, ".ssh/authorized_keys"), "utf8");
      assert.match(auth, /nexo-Port/);
      await shot("37-clave-instalada.png");
      await page.locator(".modal footer").getByRole("button", { name: "Cerrar" }).click();
    });

    await check("VNC through an SSH tunnel", async () => {
      await page.getByRole("button", { name: "Nuevo equipo" }).first().click();
      await page.getByPlaceholder(/IP o nombre/).fill("127.0.0.1");
      await page.getByLabel("Puerto", { exact: true }).fill(String(vnc.port));
      await page.getByPlaceholder("Opcional").first().fill("VNC por túnel");
      await page.getByLabel("Conectar por túnel SSH").check();
      const box = page.locator(".group-box").last();
      await box.locator("input[inputmode=numeric]").fill(String(sshd.port));
      await box.locator("label", { hasText: "Usuario" }).locator("input").fill(sshd.user);
      await shot("25-tunel-formulario.png");
      await page.getByRole("button", { name: "Guardar y conectar" }).click();
      const ask = page.locator(`input[aria-label="Contraseña de ${sshd.user}@127.0.0.1:${sshd.port}"]`);
      await ask.waitFor({ timeout: 15000 });
      await ask.fill(sshd.password);
      await page.getByRole("button", { name: "Continuar" }).click();
      await page.getByText("El servidor pide la contraseña VNC").waitFor({ timeout: 15000 });
      await page.locator(".connect-card input[type=password]").fill("nexo123");
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.locator(".statusbar").getByText("Conectado").waitFor({ timeout: 20000 });
      await page.waitForTimeout(1500);
      await shot("26-tunel-consola.png");
    });


    const vps = () => page.locator(".tab", { hasText: "VPS de prueba" }).filter({ hasNot: page.locator(".tab-kind.k-sftp") }).first();

    await check("resource monitor shows server usage", async () => {
      await vps().click();
      const mon = page.locator(".session:not(.away) .monitor");
      await mon.getByText(/\d+ %/).first().waitFor({ timeout: 15000 });
      for (const name of ["CPU", "RAM", "Disco", "Red", "Encendido"]) await mon.getByText(name, { exact: true }).waitFor();
    });

    await check("split terminal opens a second session", async () => {
      await page.getByTitle("Dividir a la derecha").click();
      const panes = page.locator(".session:not(.away) .term-group .term-pane");
      await assert.doesNotReject(panes.nth(1).waitFor({ timeout: 5000 }));
      const end = Date.now() + 15000;
      while (Date.now() < end && !/\$ ?$/m.test(await panes.nth(1).locator(".xterm-rows").innerText().catch(() => ""))) await page.waitForTimeout(250);
      await panes.nth(1).locator(".xterm").click();
      await page.keyboard.type("echo panel-$((1+1))");
      await page.keyboard.press("Enter");
      const until = Date.now() + 8000;
      while (Date.now() < until && !/panel-2/.test(await panes.nth(1).locator(".xterm-rows").innerText())) await page.waitForTimeout(200);
      assert.match(await panes.nth(1).locator(".xterm-rows").innerText(), /panel-2/);
      await page.waitForTimeout(1500);
      await shot("30-dividida-monitor.png");
    });

    await check("snippets run in the focused terminal", async () => {
      await page.getByRole("button", { name: "Snippets", exact: true }).first().click();
      await page.getByRole("button", { name: "Nuevo snippet" }).click();
      await page.getByPlaceholder(/Actualizar sistema/).fill("Saludo");
      await page.locator(".modal textarea").fill("echo snippet-$((5*5))");
      await page.locator(".modal button.primary").click();
      await page.locator(".list-row", { hasText: "Saludo" }).waitFor();
      await page.locator(".modal").waitFor({ state: "detached" });
      await shot("31-snippets.png");
      await vps().click();
      await page.locator(".toolbar").getByRole("button", { name: "Snippets" }).click();
      await page.locator(".dropdown.snippets").getByRole("button", { name: /Saludo/ }).click();
      const pane = page.locator(".session:not(.away) .term-group .term-pane").nth(1).locator(".xterm-rows");
      const until = Date.now() + 8000;
      while (Date.now() < until && !/snippet-25/.test(await pane.innerText())) await page.waitForTimeout(200);
      assert.match(await pane.innerText(), /snippet-25/);
    });

    await check("local port forwarding rule", async () => {
      await page.getByRole("button", { name: /Puertos/ }).first().click();
      await page.getByRole("button", { name: "Nueva regla" }).click();
      await page.getByLabel("Puerto de escucha").fill("17010");
      await page.getByLabel("Puerto de destino").fill(String(sshd.port));
      await page.getByPlaceholder(/PostgreSQL/).fill("SSH del VPS");
      await page.waitForTimeout(400);
      await shot("32-regla.png");
      await page.locator(".modal button.primary").click();
      await page.locator(".modal").waitFor({ state: "detached" });
      await page.locator(".list-row", { hasText: "SSH del VPS" }).getByRole("button", { name: /Iniciar/ }).click();
      await page.locator(".list-row", { hasText: "SSH del VPS" }).getByText(/^Activa/).waitFor({ timeout: 15000 });
      const banner = await new Promise((resolve, reject) => {
        const s = require("node:net").connect(17010, "127.0.0.1");
        s.once("data", (d) => (s.destroy(), resolve(d.toString())));
        s.on("error", reject);
        setTimeout(() => reject(new Error("sin banner")), 5000);
      });
      assert.match(banner, /^SSH-2\.0/);
      await page.waitForTimeout(400);
      await shot("33-puertos.png");
    });

    await check("jump host connection", async () => {
      await page.getByRole("button", { name: "Nuevo equipo" }).first().click();
      await page.getByRole("button", { name: "Terminal SSH" }).click();
      await page.getByPlaceholder(/IP o nombre/).fill("127.0.0.1");
      await page.getByLabel("Puerto", { exact: true }).fill(String(sshd.port));
      await page.getByPlaceholder("Opcional").first().fill("Interno por salto");
      await page.getByLabel("Usuario", { exact: true }).fill(sshd.user);
      await page.getByRole("combobox", { name: "Saltar por" }).click();
      await page.getByRole("option", { name: /VPS de prueba/ }).click();
      await shot("34-salto-formulario.png");
      await page.getByRole("button", { name: "Guardar y conectar" }).click();
      const ask = page.locator(`input[aria-label="Contraseña de ${sshd.user}@127.0.0.1:${sshd.port}"]`);
      await ask.waitFor({ timeout: 15000 });
      await ask.fill(sshd.password);
      await page.getByRole("button", { name: "Continuar" }).click();
      await page.locator(".statusbar").getByText("Conectado").waitFor({ timeout: 15000 });
      await page.locator(".session:not(.away) .term-group .xterm").first().click();
      await page.keyboard.type("echo via-salto");
      await page.keyboard.press("Enter");
      await waitTerm(/via-salto\s*\n/);
    });

    await check("two-pane SFTP shows this PC", async () => {
      await vps().click();
      await page.locator(".toolbar").getByRole("button", { name: /SFTP/ }).click();
      await page.locator(".session:not(.away)").getByText("Este PC").first().waitFor({ timeout: 15000 });
      await page.locator(".session:not(.away)").getByLabel("Archivos de este PC").waitFor();
      await page.waitForTimeout(800);
      await shot("35-sftp-dos-paneles.png");
    });
    await check("drop highlight goes away when the drag leaves", async () => {
      const pane = page.locator(".session:not(.away) .sftp-pane.remote");
      const dt = await page.evaluateHandle(() => {
        const d = new DataTransfer();
        d.items.add(new File(["x"], "x.txt"));
        return d;
      });
      await pane.dispatchEvent("dragover", { dataTransfer: dt });
      await page.locator(".sftp-pane.remote.drag").first().waitFor({ timeout: 2000 });
      // No dragleave, no drop: the user just let go somewhere else.
      await page.locator(".sftp-pane.remote.drag").first().waitFor({ state: "detached", timeout: 2000 });
    });
    await check("file types and properties", async () => {
      const local = page.locator(".session:not(.away)").getByLabel("Archivos de este PC");
      const row = local.locator(".sftp-row", { hasText: "notas.txt" });
      await row.locator(".file-tag", { hasText: "TXT" }).waitFor({ timeout: 5000 });
      await row.click({ button: "right" });
      await page.getByRole("menuitem", { name: "Propiedades" }).click();
      const dlg = page.getByRole("dialog", { name: "Propiedades" });
      await dlg.getByText("Documento de texto (.txt)").waitFor();
      await dlg.getByText("Creado").waitFor();
      await page.keyboard.press("Escape");
      await dlg.waitFor({ state: "hidden" });
    });
    await check("file panel beside the terminal", async () => {
      await vps().click();
      await page.locator(".toolbar").getByLabel("Panel de archivos").filter({ visible: true }).click();
      const side = page.locator(".session:not(.away) .side-files");
      await side.locator("[data-key]").first().waitFor({ timeout: 15000 });
      await shot("36-archivos-al-lado.png");
      await side.getByTitle("Cerrar el panel de archivos").click();
      await side.waitFor({ state: "detached" });
    });
    await check("dangerous paste asks first", async () => {
      await vps().click();
      await app.evaluate(({ clipboard }) => clipboard.writeText("sudo rm -rf / --no-preserve-root\n"));
      await page.locator(".session:not(.away) .term-pane .xterm").first().click();
      await page.keyboard.press("Control+Shift+V");
      await page.getByRole("button", { name: "Pegar de todos modos" }).waitFor({ timeout: 5000 });
      await page.waitForTimeout(300);
      await shot("40-aviso-pegar.png");
      await page.locator(".modal").getByRole("button", { name: "Cancelar" }).click();
    });

    await check("empties the server trash", async () => {
      await vps().click();
      const pane = page.locator(".session:not(.away) .term-pane .xterm").first();
      await pane.click();
      await page.keyboard.type("mkdir -p ~/.local/share/Trash/files ~/.local/share/Trash/info && head -c 400000 /dev/zero > ~/.local/share/Trash/files/viejo.bin && echo papelera-lista");
      await page.keyboard.press("Enter");
      await waitTerm(/papelera-lista\s*\n/);
      await page.locator(".toolbar").getByLabel("Más acciones").filter({ visible: true }).first().click();
      await shot("37b-menu-mas.png");
      await page.locator(".toolbar").getByTitle(/Vaciar papelera/).filter({ visible: true }).first().click();
      await page.locator(".cleanup").getByText(/1 elemento · /).waitFor({ timeout: 20000 });
      await shot("38-papelera.png");
      await page.locator(".modal footer").getByRole("button", { name: "Vaciar" }).click();
      await page.locator(".modal").last().getByRole("button", { name: "Vaciar" }).click();
      await page.locator(".cleanup").getByText(/Se liberaron/).waitFor({ timeout: 30000 });
      await page.locator(".cleanup").getByText("Vacía").waitFor();
      await shot("39-papelera-vacia.png");
      await page.locator(".modal footer").getByRole("button", { name: "Cerrar" }).click();
      await pane.click();
      await page.keyboard.type("ls ~/.local/share/Trash/files | wc -l | sed 's/^/quedan-/'");
      await page.keyboard.press("Enter");
      await waitTerm(/quedan-0/);
    });

    await check("security review of the server", async () => {
      await vps().click();
      await page.locator(".toolbar").getByLabel("Más acciones").filter({ visible: true }).first().click();
      await page.locator(".toolbar").getByTitle(/Revisión de seguridad/).filter({ visible: true }).first().click();
      await page.getByText(/Seguridad de VPS de prueba/).waitFor({ timeout: 5000 });
      await page.locator(".audit .checks li").first().waitFor({ timeout: 30000 });
      assert.ok((await page.locator(".audit .checks li").count()) >= 6);
      const withFix = page.locator(".audit .checks li", { has: page.getByRole("button", { name: "Ver qué hará" }) }).first();
      if (await withFix.count()) await withFix.getByRole("button", { name: "Ver qué hará" }).click();
      await page.waitForTimeout(400);
      await shot("41-revision-seguridad.png");
      await page.locator(".modal").getByLabel("Cerrar").first().click();
    });

    await check("security page, PIN lock and unlock", async () => {
      await page.getByRole("button", { name: "Seguridad", exact: true }).first().click();
      await page.getByRole("heading", { name: "Seguridad", exact: true }).waitFor();
      await page.waitForTimeout(400);
      await shot("42-pagina-seguridad.png");
      await page.getByLabel("Bloqueo con PIN").click({ force: true });
      await page.getByLabel("PIN nuevo").fill("2468");
      await page.getByLabel("Repite el PIN").fill("2468");
      await shot("43-crear-pin.png");
      await page.locator(".modal").getByRole("button", { name: "Guardar" }).click();
      const tabsBefore = await page.locator(".tab").count();
      await page.getByRole("button", { name: /Bloquear ahora/ }).click();
      await page.getByText("Nexus está bloqueado").waitFor({ timeout: 5000 });
      await page.getByLabel("PIN", { exact: true }).fill("1111");
      await page.getByRole("button", { name: "Desbloquear" }).click();
      await page.getByText(/PIN incorrecto/).waitFor({ timeout: 5000 });
      await shot("44-bloqueado.png");
      await page.getByLabel("PIN", { exact: true }).fill("2468");
      await page.getByRole("button", { name: "Desbloquear" }).click();
      await page.getByRole("heading", { name: "Seguridad", exact: true }).waitFor({ timeout: 5000 });
      assert.equal(await page.locator(".tab").count(), tabsBefore, "sessions stay open behind the lock");
      await vps().click();
      await page.keyboard.type("echo sigue-viva\n");
      await page.locator(".session:not(.away) .term-pane").getByText("sigue-viva").last().waitFor({ timeout: 5000 });
      await page.getByRole("button", { name: "Seguridad", exact: true }).first().click();
    });

    await check("encrypted backup export and import", async () => {
      const file = path.join(data, "respaldo.nexo");
      await app.evaluate(({ dialog }, f) => {
        Object.defineProperty(dialog, "showSaveDialog", { value: async () => ({ canceled: false, filePath: f }), configurable: true, writable: true });
        Object.defineProperty(dialog, "showOpenDialog", { value: async () => ({ canceled: false, filePaths: [f] }), configurable: true, writable: true });
      }, file);
      await page.getByRole("button", { name: "Exportar" }).click();
      await page.getByLabel("Contraseña del respaldo").fill("respaldo-seguro-1");
      await page.getByLabel("Repite la contraseña").fill("respaldo-seguro-1");
      await shot("45-exportar-respaldo.png");
      await page.getByRole("button", { name: "Elegir dónde guardar" }).click();
      await page.getByText(/Respaldo guardado en/).waitFor({ timeout: 15000 });
      const raw = fs.readFileSync(file, "utf8");
      assert.ok(raw.includes("nexo-backup-v1") && !raw.includes(sshd.password) && !raw.includes("PRIVATE KEY"));
      await page.getByRole("button", { name: "Importar" }).click();
      await page.getByLabel("Contraseña del respaldo").fill("otra-cosa-999");
      await page.locator(".modal").getByRole("button", { name: "Importar" }).click();
      await page.getByText(/no es correcta/).waitFor({ timeout: 15000 });
      await page.getByLabel("Contraseña del respaldo").fill("respaldo-seguro-1");
      await page.locator(".modal").getByRole("button", { name: "Importar" }).click();
      await page.getByText(/Importado: \d+ equipos/).waitFor({ timeout: 15000 });
      await page.waitForTimeout(300);
      await shot("46-respaldo-importado.png");
    });

    await check("connection history lists sessions", async () => {
      await page.getByRole("button", { name: "Seguridad", exact: true }).first().click();
      const rows = page.locator(".hist-row");
      await rows.first().waitFor({ timeout: 5000 });
      assert.ok((await rows.count()) >= 3);
      await page.locator(".hist-head").scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await shot("47-historial.png");
      await page.getByRole("button", { name: /^Equipos/ }).first().click();
    });

    await check("terminal reconnects on its own when the server drops", async () => {
      await vps().click();
      const pane = page.locator(".session:not(.away) .term-pane").first();
      await page.locator(".statusbar").getByText("Conectado").waitFor({ timeout: 15000 });
      await pane.locator(".xterm").click();
      await page.keyboard.type("echo antes-de-caer");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(500);
      // Like a reboot: every process of the user on the server dies at once.
      execSync(`pkill -KILL -u ${sshd.user} || true`);
      await page.locator(".session:not(.away) .reconnect-bar").first().waitFor({ timeout: 10000 });
      await shot("50-reconectando.png");
      await page.locator(".statusbar").getByText("Conectado").waitFor({ timeout: 20000 });
      const text = await pane.locator(".xterm-rows").innerText();
      assert.match(text, /antes-de-caer/, "keeps what was on screen");
      assert.match(text, /Reconectado a las/);
      await pane.locator(".xterm").click();
      await page.keyboard.type("echo de-$((2+3))-vuelta");
      await page.keyboard.press("Enter");
      const until = Date.now() + 8000;
      while (Date.now() < until && !/de-5-vuelta/.test(await pane.locator(".xterm-rows").innerText())) await page.waitForTimeout(200);
      assert.match(await pane.locator(".xterm-rows").innerText(), /de-5-vuelta/);
    });

    await check("typing exit closes without reconnecting", async () => {
      const pane = page.locator(".session:not(.away) .term-pane").first();
      await pane.locator(".xterm").click();
      await page.keyboard.type("exit");
      await page.keyboard.press("Enter");
      await pane.locator(".term-closed").waitFor({ timeout: 10000 });
      await page.waitForTimeout(3000);
      assert.equal(await page.locator(".session:not(.away) .reconnect-bar").count(), 0);
      await pane.getByRole("button", { name: "Reconectar" }).click();
      await page.locator(".statusbar").getByText("Conectado").waitFor({ timeout: 15000 });
    });

    await check("dark theme with terminal", async () => {
      await vps().click();
      await page.locator(".tabs").getByTitle("Personalizar").click();
      await page.getByTitle("Oscuro", { exact: true }).click();
      await page.waitForTimeout(500);
      await shot("27-terminal-oscuro-ajustes.png");
      await page.locator(".panel .icon").click();
      await page.waitForTimeout(300);
      await shot("28-terminal-oscuro.png");
    });

    await check("JX Desk themes in Personalizar", async () => {
      await page.mouse.move(600, 790); // the tooltip hides the title while hovered
      await page.waitForTimeout(300);
      await page.locator(".tabs").getByTitle("Personalizar").click();
      await page.getByTitle("JX Desk oscuro", { exact: true }).click();
      await page.waitForTimeout(400);
      const theme = await page.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()]);
      assert.deepEqual(theme, ["jx-desk-dark", "#101216"]);
      await shot("29-tema-jx-desk-oscuro-ajustes.png");
      await page.getByTitle("JX Desk", { exact: true }).click();
      await page.waitForTimeout(400);
      const font = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
      assert.match(font, /Geist/);
      await shot("29b-tema-jx-desk-ajustes.png");
      await page.locator(".panel .icon").click();
      await page.waitForTimeout(300);
      await shot("29c-tema-jx-desk.png");
    });
  } finally {
    fs.writeFileSync(path.join(shots, "e2e-results.json"), JSON.stringify(results, null, 2));
    await app.close().catch(() => {});
    vnc.stop();
    sshd.stop();
    appDisplay.kill("SIGKILL");
    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} correctas`);
    process.exit(failed.length ? 1 : 0);
  }
})();
