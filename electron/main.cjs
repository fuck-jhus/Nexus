const { app, BrowserWindow, ipcMain, protocol, net, session, safeStorage, clipboard, Menu, shell, dialog, powerMonitor } = require("electron");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { Store } = require("./store.cjs");
const { Bridge, ORIGIN } = require("./bridge.cjs");
const { probe } = require("./probe.cjs");
const { Keychain } = require("./keychain.cjs");
const { SshManager, connect, installKey } = require("./ssh.cjs");
const { Library } = require("./library.cjs");
const { Forwarder } = require("./forward.cjs");
const { Updater } = require("./updater.cjs");
const { Lock, History, sealBackup, openBackup, AUDIT_CMD, parseAudit } = require("./security.cjs");
const { existsSync, statSync } = require("node:fs");
const os = require("node:os");

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// --data-directory lets the portable build or tests keep data elsewhere.
const dataDirectory = app.commandLine.getSwitchValue("data-directory");
if (dataDirectory && path.isAbsolute(dataDirectory)) app.setPath("userData", dataDirectory);
else {
  // The app was renamed "Nexo VNC" -> "Nexo" -> "Nexus": keep reading the folder earlier versions used.
  const appData = app.getPath("appData");
  const earlier = ["Nexo", "Nexo VNC", "nexo-vnc"]
    .map((d) => path.join(appData, d))
    .filter((d) => existsSync(path.join(d, "profiles.json")))
    .sort((a, b) => statSync(path.join(b, "profiles.json")).mtimeMs - statSync(path.join(a, "profiles.json")).mtimeMs)[0];
  if (earlier) app.setPath("userData", earlier);
}

let crashes = [];
let window, bridge, store, keychain, ssh, library, forwarder, lock, history, updater, loadError = "";
// While locked only these channels answer; everything else is refused in the main process.
const WHILE_LOCKED = new Set(["bootstrap", "lock:info", "lock:unlock", "lock:lock", "prompt:answer", "window:chrome"]);
const pending = new Map();

// Ask the renderer for a password, passphrase or host-key decision.
function prompt(kind, data) {
  const pid = randomUUID();
  const p = new Promise((resolve) => {
    const timer = setTimeout(() => cancelPrompt(pid), 5 * 60 * 1000);
    pending.set(pid, (value) => (clearTimeout(timer), pending.delete(pid), resolve(value)));
    send("prompt", { pid, kind, ...data });
  });
  p.pid = pid;
  return p;
}

// A question whose connection already failed: close the dialog in the window too.
function cancelPrompt(pid) {
  if (!pending.has(pid)) return;
  pending.get(pid)(null);
  send("prompt:cancel", { pid });
}

// Passwords typed at connect time stay in memory until the app closes, so SFTP or a reconnect don't ask again.
const typed = new Map();
const remembered = (id) => ({ secret: store.password(id, "sshSecret") || typed.get(id) || null, remember: (pw) => typed.set(id, pw) });

// Resolves the bastion chain (at most 3 hops, no loops).
function jumpFor(h, seen = new Set([h.id])) {
  const j = h.jumpId && store.get(h.jumpId);
  if (!j) return null;
  if (j.protocol !== "ssh") throw new Error(`El servidor de salto «${j.name}» no es un equipo SSH.`);
  if (seen.has(j.id) || seen.size > 3) throw new Error("Los servidores de salto forman un ciclo.");
  seen.add(j.id);
  return { ...sshTarget(j, seen), purpose: "jump" };
}

function sshTarget(h, seen, purpose = "ssh") {
  return { host: h.host, port: h.port, username: h.username, auth: h.auth, keyId: h.keyId, ...remembered(h.id), jump: jumpFor(h, seen), meta: { hostId: h.id, name: h.name }, purpose };
}

function tunnelTarget(h, purpose = "tunnel") {
  const t = h.tunnel;
  return {
    meta: { hostId: h.id, name: h.name },
    purpose,
    host: t.host || h.host,
    port: t.port,
    username: t.username,
    auth: t.auth,
    keyId: t.keyId,
    ...remembered(h.id),
    jump: jumpFor(h),
    forward: { host: t.target || "127.0.0.1", port: h.port },
  };
}

const send = (channel, value) => {
  if (window && !window.isDestroyed()) window.webContents.send(channel, value);
};

function handle(channel, fn) {
  ipcMain.handle(channel, (event, value) => {
    if (!window || event.sender !== window.webContents || !event.senderFrame?.url.startsWith(ORIGIN + "/"))
      throw new Error("Origen no autorizado.");
    if (lock?.locked && !WHILE_LOCKED.has(channel)) throw new Error("Nexus está bloqueado.");
    return fn(value);
  });
}

function drives() {
  const out = [];
  for (let c = 67; c <= 90; c++) if (existsSync(`${String.fromCharCode(c)}:\\`)) out.push(`${String.fromCharCode(c)}:\\`);
  return out;
}

function endpoint(value) {
  if (!value || typeof value.host !== "string" || !Number.isInteger(value.port))
    throw new Error("Dirección no válida.");
  return value;
}

async function start() {
  Menu.setApplicationMenu(null);
  const root = path.resolve(__dirname, "../dist");
  protocol.handle("app", (request) => {
    const url = new URL(request.url);
    if (url.host !== "nexo") return new Response("Not found", { status: 404 });
    const relative = decodeURIComponent(url.pathname);
    const file = path.resolve(root, "." + (relative === "/" ? "/index.html" : relative));
    if (!file.startsWith(root + path.sep)) return new Response("Forbidden", { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) =>
    cb(permission === "clipboard-sanitized-write"),
  );

  store = new Store(app.getPath("userData"), safeStorage);
  try {
    await store.init();
  } catch (e) {
    loadError = e.message;
  }
  keychain = new Keychain(app.getPath("userData"), safeStorage);
  try {
    await keychain.init();
  } catch (e) {
    loadError = loadError || e.message;
  }
  library = new Library(app.getPath("userData"));
  try {
    await library.init();
  } catch (e) {
    loadError = loadError || e.message;
  }
  lock = new Lock(app.getPath("userData"));
  history = new History(app.getPath("userData"));
  await lock.init().catch(() => {});
  await history.init().catch(() => {});
  const log = (target, result, detail = "") => {
    if (!target?.meta) return;
    const e = history.add({ hostId: target.meta.hostId, name: target.meta.name, kind: target.purpose || "ssh", result, detail, address: `${target.username ? target.username + "@" : ""}${target.host}:${target.port}` });
    send("history:event", e);
  };
  const sshCtx = { keychain, prompt, cancelPrompt, log, get settings() { return store.settings; } };
  ssh = new SshManager(sshCtx, send);
  forwarder = new Forwarder((rule) => {
    const h = store.get(rule.hostId);
    if (!h) throw new Error("El servidor de esta regla ya no existe.");
    if (h.protocol !== "ssh") throw new Error("El servidor de esta regla no es un equipo SSH.");
    return connect(sshTarget(h, undefined, "forward"), sshCtx);
  }, send);
  const vncSessions = new Map();
  bridge = new Bridge((event) => {
    const v = vncSessions.get(event.id);
    if (v && !v.logged && (event.stage === "server-data" || event.stage === "error")) {
      v.logged = true;
      const e = history.add({ hostId: v.h.id, name: v.h.name, kind: "vnc", result: event.stage === "error" ? "fail" : "ok", detail: event.message || "", address: `${v.h.host}:${v.h.port}` });
      send("history:event", e);
    }
    if (event.stage === "tcp-closed") vncSessions.delete(event.id);
    send("session:event", event);
  }, {
    tunnel: async (spec, onStage, control) => {
      const client = await connect(spec, { ...sshCtx, onStage, control });
      const stream = await new Promise((res, rej) =>
        client.forwardOut("127.0.0.1", 0, spec.forward.host, spec.forward.port, (err, s) =>
          err ? (client.end(), rej(new Error(`El servidor SSH no pudo llegar a ${spec.forward.host}:${spec.forward.port}. Revisa el destino del túnel o que AllowTcpForwarding esté activo.`))) : res(s),
        ),
      );
      return { client, stream };
    },
  });
  await bridge.start();

  handle("bootstrap", () => lock.locked ? { locked: true, lock: lock.info(), version: app.getVersion() } : ({
    hosts: store.list(),
    settings: store.settings,
    loadError,
    vault: safeStorage.isEncryptionAvailable(),
    version: app.getVersion(),
    lock: lock.info(),
  }));

  // App lock
  handle("lock:info", () => lock.info());
  let autoStarted = false;
  var startAuto = () => {
    if (autoStarted || lock.locked) return;
    autoStarted = true;
    for (const r of library.rules) if (r.auto) forwarder.start(r).catch(() => {});
  };
  handle("lock:unlock", async (pin) => {
    const info = await lock.unlock(pin);
    setTimeout(startAuto, 300);
    return info;
  });
  handle("lock:lock", () => lock.lock());
  handle("lock:set", ({ pin, current } = {}) => lock.setPin(pin, current));
  handle("lock:disable", (current) => lock.disable(current));
  handle("lock:minutes", (m) => lock.setMinutes(m));

  // History
  handle("history:list", () => history.events.slice().reverse());
  handle("history:clear", () => history.clear());

  // Encrypted backup
  const picked = new Map();
  handle("backup:export", async (password) => {
    const data = {
      app: "nexo-vnc",
      version: app.getVersion(),
      created: new Date().toISOString(),
      hosts: store.exportAll(),
      ...keychain.exportAll(),
      snippets: library.snippets,
      rules: library.rules,
      settings: store.settings,
    };
    const sealed = await sealBackup(data, password);
    const stamp = new Date().toISOString().slice(0, 10);
    const r = await dialog.showSaveDialog(window, { title: "Guardar respaldo de Nexus", defaultPath: `nexus-respaldo-${stamp}.nexus`, filters: [{ name: "Respaldo de Nexus", extensions: ["nexus"] }] });
    if (r.canceled || !r.filePath) return null;
    await fs.writeFile(r.filePath, sealed, { mode: 0o600 });
    return { file: path.basename(r.filePath), hosts: data.hosts.length, keys: data.keys.length, snippets: data.snippets.length, rules: data.rules.length };
  });
  handle("backup:pick", async () => {
    const r = await dialog.showOpenDialog(window, { title: "Importar respaldo de Nexus", properties: ["openFile"], filters: [{ name: "Respaldo de Nexus", extensions: ["nexus", "nexo"] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const st = await fs.stat(r.filePaths[0]);
    if (st.size > 50 * 1024 * 1024) throw new Error("El archivo es demasiado grande para ser un respaldo.");
    const token = randomUUID();
    picked.set(token, await fs.readFile(r.filePaths[0], "utf8"));
    return { token, name: path.basename(r.filePaths[0]) };
  });
  handle("backup:restore", async ({ token, password } = {}) => {
    const text = picked.get(token);
    if (!text) throw new Error("Vuelve a elegir el archivo del respaldo.");
    const data = await openBackup(text, password);
    picked.delete(token);
    let hosts = 0;
    for (const h of Array.isArray(data.hosts) ? data.hosts : []) {
      try {
        await store.saveHost({ ...h, password: h.password || undefined, sshPassword: h.sshPassword || undefined });
        hosts++;
      } catch {}
    }
    const keys = await keychain.restore({ keys: data.keys, known: data.known });
    let snippets = 0;
    for (const sn of Array.isArray(data.snippets) ? data.snippets : []) await library.upsert("snippets", sn).then(() => snippets++, () => {});
    let rules = 0;
    for (const r of Array.isArray(data.rules) ? data.rules : []) await library.upsert("rules", { ...r, auto: false }).then(() => rules++, () => {});
    history.add({ kind: "backup", result: "ok", detail: `Respaldo importado: ${hosts} equipos, ${keys} claves`, name: "Respaldo" });
    return { hosts, keys, snippets, rules };
  });

  // Server security review
  handle("audit:run", async (id) => {
    const h = store.get(String(id));
    if (!h || h.protocol !== "ssh") throw new Error("La revisión de seguridad necesita un equipo SSH.");
    const client = await connect(sshTarget(h, undefined, "audit"), sshCtx);
    const out = await new Promise((resolve, reject) => {
      client.exec(AUDIT_CMD, (err, stream) => {
        if (err) return reject(new Error("El servidor no permitió ejecutar la revisión."));
        let text = "";
        const t = setTimeout(() => (stream.close(), reject(new Error("La revisión tardó demasiado."))), 60000);
        stream.on("data", (d) => (text += d));
        stream.stderr.on("data", () => {});
        stream.on("close", () => (clearTimeout(t), resolve(text)));
      });
    }).finally(() => client.end());
    return parseAudit(out, h);
  });
  handle("host:save", (h) => {
    if (loadError) throw new Error(loadError);
    // Forget a typed password only when it may no longer fit: new password, other user or other server.
    const before = h?.id ? store.get(h.id) : null;
    if (before && (h.sshPassword !== undefined || (h.username !== undefined && h.username !== before.username) || (h.host !== undefined && h.host !== before.host) || (h.port !== undefined && h.port !== before.port))) typed.delete(h.id);
    return store.saveHost(h);
  });
  handle("host:remove", (id) => {
    if (loadError) throw new Error(loadError);
    typed.delete(String(id));
    return store.removeHost(String(id));
  });
  handle("settings:save", (s) => {
    const saved = store.saveSettings(s);
    updater?.schedule(store.settings.autoUpdate);
    return saved;
  });

  // Updates from GitHub Releases
  updater = new Updater({ app, fetch: (url, init) => net.fetch(url, init) });
  updater.on("state", (st) => send("update:state", st));
  handle("update:state", () => updater.state);
  handle("update:check", () => updater.check());
  handle("update:download", () => updater.download());
  handle("update:install", () => updater.install());
  handle("update:page", () => shell.openExternal(updater.state.url || updater.page()));
  handle("session:open", ({ id, password } = {}) => {
    const h = store.get(id);
    if (!h) throw new Error("Ese equipo ya no existe.");
    if (bridge.sessions.size >= 12) throw new Error("Cierra alguna sesión antes de abrir otra.");
    const pass = typeof password === "string" ? password : store.password(id);
    if (h.protocol === "ssh") throw new Error("Ese equipo es SSH.");
    const opened = bridge.open(h.host, h.port, h.tunnel?.enabled ? tunnelTarget(h) : null);
    vncSessions.set(opened.id, { h, logged: false });
    return { ...opened, password: pass };
  });
  handle("prompt:answer", ({ pid, value } = {}) => pending.get(pid)?.(value ?? null));

  // Keychain
  handle("keys:list", () => ({ keys: keychain.list(), known: keychain.knownList() }));
  handle("keys:import", (v) => keychain.importKey(v || {}));
  handle("keys:importFile", async () => {
    const r = await dialog.showOpenDialog(window, { title: "Importar clave privada", properties: ["openFile"], filters: [{ name: "Claves", extensions: ["*"] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const stat = await fs.stat(r.filePaths[0]);
    if (stat.size > 64 * 1024) throw new Error("Ese archivo es demasiado grande para ser una clave.");
    return { name: path.basename(r.filePaths[0]).replace(/\.(ppk|pem|key)$/i, ""), privateKey: await fs.readFile(r.filePaths[0], "utf8") };
  });
  handle("keys:generate", (v) => keychain.generate(v || {}));
  handle("keys:rename", ({ id, name } = {}) => keychain.rename(id, name));
  handle("keys:remove", (id) => keychain.remove(String(id)));
  handle("known:forget", (host) => keychain.forget(String(host)));
  handle("keys:install", async ({ keyId, hostId, useIt } = {}) => {
    const h = store.get(String(hostId));
    if (!h || h.protocol !== "ssh") throw new Error("Elige un equipo SSH.");
    const r = await installKey(sshTarget(h, undefined, "install"), String(keyId), sshCtx);
    if (useIt && r.verified) {
      const { secret, sshSecret, ...rest } = h;
      const saved = await store.saveHost({ ...rest, auth: "key", keyId: String(keyId) });
      return { ...r, hosts: saved.hosts };
    }
    return { ...r, hosts: store.list() };
  });

  // SSH terminal
  handle("ssh:open", ({ id, cols, rows, quick } = {}) => {
    const h = store.get(id);
    if (!h || h.protocol !== "ssh") throw new Error("Ese equipo SSH ya no existe.");
    return ssh.openShell(sshTarget(h), {
      cols,
      rows,
      // Automatic reconnection tries often, so each try gives up sooner.
      timeout: quick ? 8000 : undefined,
      onOs: async (os) => {
        if (store.get(h.id)?.detectedOs === os) return;
        await store.setDetectedOs(h.id, os).catch(() => {});
        window?.webContents.send("host:os", { id: h.id, os });
      },
    });
  });
  handle("ssh:write", ({ id, data } = {}) => typeof data === "string" && ssh.write(id, data));
  // Keystrokes go fire-and-forget (no reply round trip) so typing stays snappy.
  ipcMain.on("ssh:type", (event, { id, data } = {}) => {
    if (!window || event.sender !== window.webContents || !event.senderFrame?.url.startsWith(ORIGIN + "/")) return;
    if (lock?.locked || typeof data !== "string") return;
    try {
      ssh.write(id, data);
    } catch {}
  });
  handle("ssh:resize", ({ id, cols, rows } = {}) => Number.isInteger(cols) && Number.isInteger(rows) && ssh.resize(id, cols, rows));
  handle("ssh:close", (id) => ssh.closeShell(String(id)));
  handle("ssh:stats", (id) => ssh.stats(String(id)));
  handle("ssh:cleanupScan", (id) => ssh.cleanupScan(String(id)));
  handle("ssh:cleanup", ({ id, items } = {}) => ssh.cleanup(String(id), items));

  // SFTP
  handle("sftp:open", (id) => {
    const h = store.get(id);
    if (!h) throw new Error("Ese equipo ya no existe.");
    if (h.protocol === "ssh") return ssh.openSftp(sshTarget(h, undefined, "sftp"));
    if (h.tunnel?.enabled) return ssh.openSftp(tunnelTarget(h, "sftp"));
    throw new Error("Este equipo no tiene acceso SSH configurado.");
  });
  handle("sftp:list", ({ id, path: p } = {}) => ssh.list(id, String(p)));
  handle("sftp:attach", (shellId) => ssh.attachSftp(String(shellId)));
  handle("sftp:details", ({ id, path: p } = {}) => ssh.details(String(id), String(p)));
  handle("sftp:mkdir", ({ id, path: p } = {}) => ssh.mkdir(id, String(p)));
  handle("sftp:rename", ({ id, from, to } = {}) => ssh.rename(id, String(from), String(to)));
  handle("sftp:remove", ({ id, path: p, dir } = {}) => ssh.remove(id, String(p), !!dir));
  handle("sftp:download", async ({ id, path: remote } = {}) => {
    const r = await dialog.showSaveDialog(window, { title: "Guardar archivo", defaultPath: path.posix.basename(String(remote)) });
    if (r.canceled || !r.filePath) return null;
    return ssh.transfer(id, "download", r.filePath, String(remote));
  });
  handle("sftp:upload", async ({ id, dir, files } = {}) => {
    let list = Array.isArray(files) ? files.filter((f) => typeof f === "string" && path.isAbsolute(f)) : [];
    if (!list.length) {
      const r = await dialog.showOpenDialog(window, { title: "Subir archivos", properties: ["openFile", "multiSelections"] });
      if (r.canceled) return [];
      list = r.filePaths;
    }
    for (const f of list) void ssh.transferTree(id, "upload", f, path.posix.join(String(dir), path.basename(f)));
    return list.map((f) => ({ name: path.basename(f) }));
  });
  handle("sftp:downloadTo", ({ id, path: remote, dir } = {}) => {
    if (typeof dir !== "string" || !path.isAbsolute(dir)) throw new Error("Carpeta local no válida.");
    void ssh.transferTree(id, "download", path.join(dir, path.posix.basename(String(remote))), String(remote));
    return { name: path.posix.basename(String(remote)) };
  });
  handle("sftp:close", (id) => ssh.closeSftp(String(id)));

  // Local files for the two-pane SFTP view.
  handle("local:home", () => ({ home: os.homedir(), sep: path.sep, roots: process.platform === "win32" ? drives() : ["/"] }));
  handle("local:list", async (dir) => {
    if (typeof dir !== "string" || !path.isAbsolute(dir)) throw new Error("Carpeta local no válida.");
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch((e) => {
      throw new Error(e.code === "EACCES" || e.code === "EPERM" ? "No tienes permiso para abrir esa carpeta." : e.code === "ENOENT" ? "Esa carpeta no existe." : e.message);
    });
    const out = [];
    for (const d of entries) {
      const full = path.join(dir, d.name);
      const st = await fs.stat(full).catch(() => null);
      if (!st) continue;
      out.push({ name: d.name, path: full, dir: st.isDirectory(), size: st.size, mtime: Math.floor(st.mtimeMs / 1000), atime: Math.floor(st.atimeMs / 1000), birth: Math.floor((st.birthtimeMs || st.ctimeMs) / 1000) });
    }
    return out.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
  });
  handle("local:mkdir", (p) => {
    if (typeof p !== "string" || !path.isAbsolute(p)) throw new Error("Ruta no válida.");
    return fs.mkdir(p);
  });
  handle("local:reveal", (p) => typeof p === "string" && path.isAbsolute(p) && shell.showItemInFolder(p));

  // Snippets and port forwarding
  handle("lib:get", () => ({ snippets: library.snippets, rules: library.rules, status: forwarder.status() }));
  handle("snippet:save", (v) => library.upsert("snippets", v));
  handle("snippet:remove", (id) => library.remove("snippets", String(id)));
  handle("rule:save", async (v) => {
    const r = await library.upsert("rules", v);
    if (forwarder.active.has(r.id)) {
      forwarder.stop(r.id);
      await forwarder.start(r);
    }
    return r;
  });
  handle("rule:remove", (id) => (forwarder.stop(String(id)), library.remove("rules", String(id))));
  handle("fwd:start", (id) => {
    const r = library.rules.find((x) => x.id === id);
    if (!r) throw new Error("Esa regla ya no existe.");
    return forwarder.start(r);
  });
  handle("fwd:stop", (id) => forwarder.stop(String(id)));
  handle("session:close", (id) => bridge.close(String(id)));
  handle("probe", (value) => {
    const { host, port } = endpoint(value);
    return probe(host, port);
  });
  handle("clipboard:read", () => clipboard.readText());
  handle("clipboard:write", (value) => {
    if (typeof value === "string") clipboard.writeText(value);
  });
  handle("window:chrome", ({ color, symbol } = {}) => {
    const hex = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
    if (process.platform !== "darwin" && hex(color) && hex(symbol)) window.setTitleBarOverlay({ color, symbolColor: symbol, height: 44 });
  });
  handle("window:fullscreen", () => {
    window.setFullScreen(!window.isFullScreen());
    return window.isFullScreen();
  });

  window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 860,
    minHeight: 560,
    backgroundColor: "#0f1117",
    title: "Nexus",
    icon: path.join(__dirname, "../assets/icon.ico"),
    autoHideMenuBar: true,
    // Our own title bar: the tab strip is the drag area and Windows draws only the
    // min/max/close buttons, tinted to the theme (see window:chrome).
    titleBarStyle: "hidden",
    titleBarOverlay: process.platform === "darwin" ? undefined : { color: "#f7f7f9", symbolColor: "#1d1d1f", height: 44 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (e) => e.preventDefault());
  window.webContents.on("render-process-gone", (_e, details) => {
    for (const s of [...bridge.sessions.values()]) bridge.close(s.id);
    ssh.closeAll();
    forwarder.stopAll();
    // Questions the dead window can no longer answer.
    for (const pid of [...pending.keys()]) cancelPrompt(pid);
    // Bring the window back instead of leaving it blank (but not if it keeps crashing).
    const now = Date.now();
    crashes = crashes.filter((t) => now - t < 60000);
    crashes.push(now);
    if (details?.reason !== "clean-exit" && crashes.length <= 2 && !window.isDestroyed()) setTimeout(() => window.isDestroyed() || window.reload(), 400);
  });
  window.once("ready-to-show", () => window.show());
  // Lock when Windows locks or the PC sleeps.
  const autoLock = () => {
    if (lock.config.enabled && !lock.locked) {
      lock.lock();
      send("lock:locked", lock.info());
    }
  };
  powerMonitor.on("lock-screen", autoLock);
  powerMonitor.on("suspend", autoLock);
  await window.loadURL(ORIGIN + "/");
  // Rules marked "start with the app" come up once the window can answer prompts.
  setTimeout(startAuto, 1500);
  updater.schedule(store.settings.autoUpdate);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(start).catch((error) => {
    require("electron").dialog.showErrorBox("Nexus", error.message || "No se pudo iniciar.");
    app.quit();
  });
}
app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => {
  ssh?.closeAll();
  forwarder?.stopAll();
  void bridge?.stop();
});
