const { isIP } = require("node:net");
const { randomUUID } = require("node:crypto");
const { readFile, writeFile, mkdir, rename } = require("node:fs/promises");
const path = require("node:path");

const HOSTNAME =
  /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
const UUID = /^[0-9a-f-]{36}$/;

function text(value, label, max, required = false) {
  if (value == null) value = "";
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) throw new Error(`${label} no es válido.`);
  return value.trim();
}

function portOf(value, label) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`${label} debe estar entre 1 y 65535.`);
  return n;
}

function address(value, label, fallback) {
  const v = text(value, label, 253) || fallback;
  if (!isIP(v) && !HOSTNAME.test(v)) throw new Error(`${label} no es válido.`);
  return v;
}

function validateSnippet(input) {
  if (!input || typeof input !== "object") throw new Error("Snippet no válido.");
  if (input.id && !UUID.test(input.id)) throw new Error("Identificador no válido.");
  const command = typeof input.command === "string" ? input.command.replace(/\r\n?/g, "\n") : "";
  if (!command.trim() || command.length > 20000) throw new Error("Escribe el comando del snippet.");
  return {
    id: input.id || randomUUID(),
    name: text(input.name, "El nombre", 80) || command.split("\n")[0].slice(0, 40),
    command,
    run: input.run !== false,
    group: text(input.group, "El grupo", 60),
  };
}

/**
 * local:   127.0.0.1:bindPort on this PC  -> destHost:destPort seen from the server
 * remote:  bindPort on the server         -> destHost:destPort seen from this PC
 * dynamic: SOCKS5 proxy on 127.0.0.1:bindPort, everything exits through the server
 */
function validateRule(input) {
  if (!input || typeof input !== "object") throw new Error("Regla no válida.");
  if (input.id && !UUID.test(input.id)) throw new Error("Identificador no válido.");
  if (!UUID.test(String(input.hostId || ""))) throw new Error("Elige el servidor SSH de la regla.");
  const type = ["local", "remote", "dynamic"].includes(input.type) ? input.type : "local";
  const bindPort = portOf(input.bindPort, "El puerto de escucha");
  const rule = {
    id: input.id || randomUUID(),
    name: text(input.name, "El nombre", 80),
    hostId: input.hostId,
    type,
    bindHost: address(input.bindHost, "La dirección de escucha", "127.0.0.1"),
    bindPort,
    destHost: type === "dynamic" ? "" : address(input.destHost, "El destino", "127.0.0.1"),
    destPort: type === "dynamic" ? 0 : portOf(input.destPort, "El puerto de destino"),
    auto: !!input.auto,
  };
  if (!rule.name) rule.name = type === "dynamic" ? `SOCKS :${bindPort}` : `:${bindPort} → ${rule.destHost}:${rule.destPort}`;
  return rule;
}

async function atomicWrite(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  await rename(tmp, file);
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return fallback;
    throw new Error(`No se pudo leer ${path.basename(file)}.`);
  }
}

/** Snippets and port-forwarding rules, each in its own JSON file. */
class Library {
  constructor(directory) {
    this.snippetsFile = path.join(directory, "snippets.json");
    this.rulesFile = path.join(directory, "forwards.json");
    this.snippets = [];
    this.rules = [];
    this.queue = Promise.resolve();
  }
  async init() {
    const keep = (list, check) =>
      (Array.isArray(list) ? list : []).flatMap((x) => {
        try {
          return [check(x)];
        } catch {
          return [];
        }
      });
    this.snippets = keep((await readJson(this.snippetsFile, {})).snippets, validateSnippet);
    this.rules = keep((await readJson(this.rulesFile, {})).rules, validateRule);
  }
  serial(fn) {
    const op = this.queue.then(fn);
    this.queue = op.catch(() => {});
    return op;
  }
  upsert(kind, input) {
    return this.serial(async () => {
      const item = kind === "snippets" ? validateSnippet(input) : validateRule(input);
      const list = this[kind];
      if (kind === "rules" && list.some((r) => r.id !== item.id && r.type !== "remote" && item.type !== "remote" && r.bindPort === item.bindPort))
        throw new Error(`Ya hay otra regla que escucha en el puerto ${item.bindPort} de este PC.`);
      const next = list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
      await this.write(kind, next);
      return item;
    });
  }
  remove(kind, id) {
    return this.serial(async () => {
      await this.write(kind, this[kind].filter((x) => x.id !== id));
      return this[kind];
    });
  }
  async write(kind, next) {
    if (kind === "snippets") await atomicWrite(this.snippetsFile, { version: 1, snippets: next });
    else await atomicWrite(this.rulesFile, { version: 1, rules: next });
    this[kind] = next;
  }
}

module.exports = { Library, validateSnippet, validateRule };
