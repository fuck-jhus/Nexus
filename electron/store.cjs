const { isIP } = require("node:net");
const { OS_IDS } = require("./osdetect.cjs");
const { randomUUID } = require("node:crypto");
const { readFile, writeFile, mkdir, rename } = require("node:fs/promises");
const path = require("node:path");

const LAYOUTS = ["us", "es", "latam", "de", "fr"];
const HOSTNAME =
  /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;

function text(value, label, max, required = false) {
  if (value == null) value = "";
  if (typeof value !== "string" || value.length > max || (required && !value.trim()))
    throw new Error(`${label} no es válido.`);
  return value.trim();
}

/** Normalize a host. Keeps the 1.x profile fields so older versions can still read the file. */
function validateHost(input) {
  if (!input || typeof input !== "object") throw new Error("Equipo no válido.");
  const host = text(input.host, "La dirección", 253, true);
  if (!isIP(host) && !HOSTNAME.test(host))
    throw new Error("Escribe solo la IP o el nombre del servidor, sin puerto ni protocolo.");
  const port = Number(input.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("El puerto debe estar entre 1 y 65535.");
  if (input.id && !/^[0-9a-f-]{36}$/.test(input.id)) throw new Error("Identificador no válido.");
  const protocol = input.protocol === "ssh" ? "ssh" : "vnc";
  const auth = (v) => (["password", "key", "agent"].includes(v) ? v : "password");
  const keyId = (v) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : "");
  const user = (v, required) => {
    const u = text(v, "El usuario", 64);
    if (required && !u) throw new Error("Escribe el usuario SSH (por ejemplo root).");
    if (u && !/^[a-zA-Z0-9._@-]+$/.test(u)) throw new Error("El usuario SSH tiene caracteres no válidos.");
    return u;
  };
  const t = input.tunnel && typeof input.tunnel === "object" ? input.tunnel : {};
  const tunnelOn = protocol === "vnc" && !!t.enabled;
  const tunnelHost = text(t.host, "El servidor SSH", 253);
  if (tunnelHost && !isIP(tunnelHost) && !HOSTNAME.test(tunnelHost)) throw new Error("El servidor SSH del túnel no es válido.");
  const tunnelPort = t.port == null || t.port === "" ? 22 : Number(t.port);
  if (!Number.isInteger(tunnelPort) || tunnelPort < 1 || tunnelPort > 65535) throw new Error("El puerto SSH del túnel debe estar entre 1 y 65535.");
  const target = text(t.target, "El destino del túnel", 253) || "127.0.0.1";
  if (!isIP(target) && !HOSTNAME.test(target)) throw new Error("El destino VNC del túnel no es válido.");
  return {
    protocol,
    username: protocol === "ssh" ? user(input.username, true) : "",
    auth: protocol === "ssh" ? auth(input.auth) : "password",
    keyId: protocol === "ssh" ? keyId(input.keyId) : "",
    // Another saved SSH host used as a bastion (also for the VNC tunnel).
    jumpId: (protocol === "ssh" || tunnelOn) && input.jumpId !== input.id ? keyId(input.jumpId) : "",
    tunnel: tunnelOn
      ? { enabled: true, host: tunnelHost, port: tunnelPort, username: user(t.username, true), auth: auth(t.auth), keyId: keyId(t.keyId), target }
      : { enabled: false },
    id: input.id || randomUUID(),
    name: text(input.name, "El nombre", 80) || host,
    host,
    port,
    group: text(input.group, "El grupo", 60),
    note: text(input.note, "La nota", 500),
    layout: LAYOUTS.includes(input.layout) ? input.layout : "us",
    inputMode: ["adapt", "physical", "unicode"].includes(input.inputMode) ? input.inputMode : "adapt",
    favorite: !!input.favorite,
    color: typeof input.color === "string" && /^#[0-9a-f]{6}$/i.test(input.color) ? input.color : "",
    os: OS_IDS.includes(input.os) ? input.os : "",
    detectedOs: OS_IDS.includes(input.detectedOs) ? input.detectedOs : "",
  };
}

const DEFAULT_SETTINGS = {
  theme: "light",
  accent: "#007aff",
  scale: "fit",
  smoothing: false,
  background: "theme",
  padding: 0,
  cursor: "remote",
  quality: 6,
  compression: 2,
  pasteDelay: 25,
  confirmMultiline: false,
  sidebar: true,
  termFont: "Cascadia Mono",
  termSize: 14,
  termLineHeight: 1.2,
  termScheme: "auto",
  termCursor: "block",
  termBlink: true,
  termScrollback: 5000,
  copyOnSelect: false,
  termHighlight: true,
  autoUpdate: true,
  ctrlVPaste: true,
  termMonitor: true,
  termPasteGuard: true,
  autoReconnect: true,
  agent: "openssh",
  motion: true,
};

function validateSettings(input) {
  const s = { ...DEFAULT_SETTINGS };
  if (!input || typeof input !== "object") return s;
  const pick = (key, ok) => {
    if (key in input && ok(input[key])) s[key] = input[key];
  };
  const int = (min, max) => (v) => Number.isInteger(v) && v >= min && v <= max;
  pick("theme", (v) => typeof v === "string" && /^[a-z-]{1,24}$/.test(v));
  pick("accent", (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v));
  pick("scale", (v) => ["fit", "original", "fill"].includes(v));
  pick("smoothing", (v) => typeof v === "boolean");
  pick("background", (v) => v === "theme" || (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)));
  pick("padding", int(0, 48));
  pick("cursor", (v) => ["remote", "dot", "none"].includes(v));
  pick("quality", int(0, 9));
  pick("compression", int(0, 9));
  pick("pasteDelay", int(0, 500));
  pick("confirmMultiline", (v) => typeof v === "boolean");
  pick("sidebar", (v) => typeof v === "boolean");
  pick("termFont", (v) => typeof v === "string" && /^[\w .-]{1,40}$/.test(v));
  pick("termSize", int(9, 28));
  pick("termLineHeight", (v) => typeof v === "number" && v >= 1 && v <= 2);
  pick("termScheme", (v) => typeof v === "string" && /^[a-z-]{1,24}$/.test(v));
  pick("termCursor", (v) => ["block", "bar", "underline"].includes(v));
  pick("termBlink", (v) => typeof v === "boolean");
  pick("termScrollback", int(500, 100000));
  pick("copyOnSelect", (v) => typeof v === "boolean");
  pick("termHighlight", (v) => typeof v === "boolean");
  pick("autoUpdate", (v) => typeof v === "boolean");
  pick("ctrlVPaste", (v) => typeof v === "boolean");
  pick("termMonitor", (v) => typeof v === "boolean");
  pick("termPasteGuard", (v) => typeof v === "boolean");
  pick("autoReconnect", (v) => typeof v === "boolean");
  pick("agent", (v) => ["openssh", "pageant"].includes(v));
  pick("motion", (v) => typeof v === "boolean");
  return s;
}

async function atomicWrite(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  await rename(tmp, file);
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw new Error(`No se pudo leer ${path.basename(file)}. Haz una copia y revisa el archivo.`);
  }
}

class Store {
  constructor(directory, vault) {
    this.hostsFile = path.join(directory, "profiles.json");
    this.settingsFile = path.join(directory, "settings.json");
    this.vault = vault;
    this.hosts = [];
    this.settings = { ...DEFAULT_SETTINGS };
    this.queue = Promise.resolve();
  }
  async init() {
    const data = await readJson(this.hostsFile);
    if (data) {
      if (!Array.isArray(data.profiles)) throw new Error("profiles.json no tiene un formato válido.");
      this.hosts = data.profiles.flatMap((p) => {
        try {
          return [{ ...validateHost(p), ...(typeof p.secret === "string" ? { secret: p.secret } : {}), ...(typeof p.sshSecret === "string" ? { sshSecret: p.sshSecret } : {}) }];
        } catch {
          return [];
        }
      });
    }
    this.settings = validateSettings(await readJson(this.settingsFile).catch(() => null));
  }
  list() {
    return this.hosts.map(({ secret, sshSecret, ...h }) => ({ ...h, hasPassword: !!secret, hasSshPassword: !!sshSecret }));
  }
  password(id, field = "secret") {
    const h = this.hosts.find((h) => h.id === id);
    if (!h) throw new Error("Ese equipo ya no existe.");
    if (!h[field]) return "";
    try {
      return this.vault.decryptString(Buffer.from(h[field], "base64"));
    } catch {
      throw new Error("No se pudo descifrar la contraseña guardada. Vuelve a escribirla al editar el equipo.");
    }
  }
  get(id) {
    return this.hosts.find((h) => h.id === id);
  }
  serial(fn) {
    const op = this.queue.then(fn);
    this.queue = op.catch(() => {});
    return op;
  }
  saveHost(input) {
    return this.serial(async () => {
      const h = validateHost(input);
      const previous = this.hosts.find((x) => x.id === h.id);
      if (input.detectedOs === undefined && previous?.detectedOs) h.detectedOs = previous.detectedOs;
      if (input.password === null) {
        // explicit removal
      } else if (typeof input.password === "string" && input.password) {
        if (input.password.length > 1024) throw new Error("Contraseña no válida.");
        if (!this.vault.isEncryptionAvailable())
          throw new Error("El cifrado de contraseñas del sistema no está disponible.");
        h.secret = this.vault.encryptString(input.password).toString("base64");
      } else if (previous?.secret) h.secret = previous.secret;
      if (input.sshPassword === null) {
        // explicit removal
      } else if (typeof input.sshPassword === "string" && input.sshPassword) {
        if (input.sshPassword.length > 1024) throw new Error("Contraseña no válida.");
        if (!this.vault.isEncryptionAvailable()) throw new Error("El cifrado de contraseñas del sistema no está disponible.");
        h.sshSecret = this.vault.encryptString(input.sshPassword).toString("base64");
      } else if (previous?.sshSecret) h.sshSecret = previous.sshSecret;
      const next = previous ? this.hosts.map((x) => (x.id === h.id ? h : x)) : [...this.hosts, h];
      await atomicWrite(this.hostsFile, { version: 1, profiles: next });
      this.hosts = next;
      return { host: this.list().find((x) => x.id === h.id), hosts: this.list() };
    });
  }
  /** Remembers the system seen on the server, for its icon. */
  setDetectedOs(id, os) {
    return this.serial(async () => {
      if (!OS_IDS.includes(os) || !this.hosts.some((h) => h.id === id)) return;
      this.hosts = this.hosts.map((h) => (h.id === id ? { ...h, detectedOs: os } : h));
      await atomicWrite(this.hostsFile, { version: 1, profiles: this.hosts });
    });
  }
  removeHost(id) {
    return this.serial(async () => {
      const next = this.hosts.filter((h) => h.id !== id);
      await atomicWrite(this.hostsFile, { version: 1, profiles: next });
      this.hosts = next;
      return this.list();
    });
  }
  /** Hosts with their passwords in clear text, only for an encrypted backup. */
  exportAll() {
    return this.hosts.map(({ secret, sshSecret, ...h }) => ({
      ...h,
      ...(secret ? { password: this.password(h.id, "secret") } : {}),
      ...(sshSecret ? { sshPassword: this.password(h.id, "sshSecret") } : {}),
    }));
  }
  saveSettings(input) {
    return this.serial(async () => {
      const next = validateSettings({ ...this.settings, ...input });
      await atomicWrite(this.settingsFile, next);
      this.settings = next;
      return next;
    });
  }
}

module.exports = { Store, validateHost, validateSettings, DEFAULT_SETTINGS };
