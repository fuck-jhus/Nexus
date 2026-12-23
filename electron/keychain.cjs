const { randomUUID, createHash } = require("node:crypto");
const { readFile, writeFile, mkdir, rename } = require("node:fs/promises");
const path = require("node:path");
const { utils } = require("ssh2");
const { ppkToOpenSSH } = require("./ppk.cjs");

function fingerprintOf(publicBlob) {
  return "SHA256:" + createHash("sha256").update(publicBlob).digest("base64").replace(/=+$/, "");
}

function parse(privateKey, passphrase) {
  const parsed = utils.parseKey(privateKey, passphrase || undefined);
  if (parsed instanceof Error) {
    if (/encrypted|passphrase/i.test(parsed.message))
      throw Object.assign(new Error(passphrase ? "La frase de paso no es correcta." : "Esta clave está protegida con una frase de paso."), { code: "PASSPHRASE" });
    throw new Error("No es una clave privada válida (OpenSSH, PEM o PuTTY .ppk).");
  }
  const key = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!key.isPrivateKey()) throw new Error("Eso es una clave pública. Importa la clave privada.");
  const blob = key.getPublicSSH();
  return {
    type: key.type,
    fingerprint: fingerprintOf(blob),
    publicKey: `${key.type} ${blob.toString("base64")}${key.comment ? " " + key.comment : ""}`,
  };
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

/** SSH keys (private parts encrypted by the OS) and trusted host keys. */
class Keychain {
  constructor(directory, vault) {
    this.keysFile = path.join(directory, "keys.json");
    this.knownFile = path.join(directory, "known_hosts.json");
    this.vault = vault;
    this.keys = [];
    this.known = {};
    this.queue = Promise.resolve();
  }
  async init() {
    const data = await readJson(this.keysFile, { keys: [] });
    this.keys = Array.isArray(data.keys) ? data.keys : [];
    const known = await readJson(this.knownFile, { hosts: {} });
    this.known = known.hosts && typeof known.hosts === "object" ? known.hosts : {};
  }
  serial(fn) {
    const op = this.queue.then(fn);
    this.queue = op.catch(() => {});
    return op;
  }
  encrypt(text) {
    if (!this.vault.isEncryptionAvailable()) throw new Error("El cifrado del sistema no está disponible para guardar claves.");
    return this.vault.encryptString(text).toString("base64");
  }
  decrypt(b64) {
    try {
      return this.vault.decryptString(Buffer.from(b64, "base64"));
    } catch {
      throw new Error("No se pudo descifrar la clave guardada en este usuario de Windows.");
    }
  }
  list() {
    return this.keys.map(({ secret, passSecret, ...k }) => ({ ...k, hasPassphrase: !!k.encrypted, savedPassphrase: !!passSecret }));
  }
  save(next) {
    return atomicWrite(this.keysFile, { version: 1, keys: next }).then(() => {
      this.keys = next;
      return this.list();
    });
  }
  importKey({ name, privateKey, passphrase, savePassphrase = true }) {
    return this.serial(async () => {
      if (typeof privateKey !== "string" || privateKey.length > 64 * 1024) throw new Error("Clave no válida.");
      let text = privateKey.trim() + "\n";
      // PuTTY keys are converted once; the converted key is stored encrypted by the OS.
      if (/^PuTTY-User-Key-File-/.test(text)) {
        text = ppkToOpenSSH(text, passphrase);
        passphrase = undefined;
      }
      let info;
      try {
        info = parse(text);
      } catch (e) {
        if (e.code !== "PASSPHRASE" || !passphrase) throw e;
        info = parse(text, passphrase);
      }
      const encrypted = !safeParse(text);
      if (this.keys.some((k) => k.fingerprint === info.fingerprint)) throw new Error("Esa clave ya está en el llavero.");
      const key = {
        id: randomUUID(),
        name: (typeof name === "string" && name.trim().slice(0, 80)) || `Clave ${info.type}`,
        type: info.type,
        fingerprint: info.fingerprint,
        publicKey: info.publicKey,
        encrypted,
        created: new Date().toISOString(),
        secret: this.encrypt(text),
        ...(encrypted && savePassphrase ? { passSecret: this.encrypt(passphrase) } : {}),
      };
      return this.save([...this.keys, key]);
    });
  }
  generate({ name, type = "ed25519", bits = 4096, passphrase, savePassphrase = true }) {
    if (!["ed25519", "rsa", "ecdsa"].includes(type)) throw new Error("Tipo de clave no válido.");
    const comment = `nexo-vnc ${String(name || type).replace(/\s+/g, "-").slice(0, 40)}`;
    const opts = { comment, ...(type === "rsa" ? { bits } : type === "ecdsa" ? { bits: 256 } : {}) };
    if (passphrase) Object.assign(opts, { passphrase, cipher: "aes256-ctr" });
    const pair = utils.generateKeyPairSync(type, opts);
    return this.importKey({ name: name || `Clave ${type}`, privateKey: pair.private, passphrase, savePassphrase });
  }
  rename(id, name) {
    return this.serial(() => this.save(this.keys.map((k) => (k.id === id ? { ...k, name: String(name).trim().slice(0, 80) || k.name } : k))));
  }
  remove(id) {
    return this.serial(() => this.save(this.keys.filter((k) => k.id !== id)));
  }
  /** Returns { privateKey, passphrase? } for ssh2, or needsPassphrase. */
  material(id) {
    const k = this.keys.find((k) => k.id === id);
    if (!k) throw new Error("La clave asignada ya no está en el llavero.");
    return { privateKey: this.decrypt(k.secret), passphrase: k.passSecret ? this.decrypt(k.passSecret) : undefined, encrypted: k.encrypted, name: k.name };
  }
  /** Plain copy of everything for an encrypted backup. */
  exportAll() {
    return {
      keys: this.keys.map(({ secret, passSecret, ...k }) => ({ ...k, privateKey: this.decrypt(secret), ...(passSecret ? { passphrase: this.decrypt(passSecret) } : {}) })),
      known: this.known,
    };
  }
  /** Restores keys (same id wins) and trusted hosts from a backup. */
  restore({ keys = [], known = {} } = {}) {
    return this.serial(async () => {
      let list = [...this.keys];
      let added = 0;
      for (const k of Array.isArray(keys) ? keys : []) {
        if (!k || typeof k.privateKey !== "string" || !/^[0-9a-f-]{36}$/.test(k.id || "")) continue;
        const entry = {
          id: k.id,
          name: String(k.name || "Clave").slice(0, 80),
          type: String(k.type || ""),
          fingerprint: String(k.fingerprint || ""),
          publicKey: String(k.publicKey || ""),
          encrypted: !!k.encrypted,
          created: k.created || new Date().toISOString(),
          secret: this.encrypt(k.privateKey),
          ...(typeof k.passphrase === "string" ? { passSecret: this.encrypt(k.passphrase) } : {}),
        };
        list = list.filter((x) => x.id !== entry.id && x.fingerprint !== entry.fingerprint);
        list.push(entry);
        added++;
      }
      await atomicWrite(this.keysFile, { version: 1, keys: list });
      this.keys = list;
      const nextKnown = { ...this.known };
      for (const [h, v] of Object.entries(known && typeof known === "object" ? known : {}))
        if (!nextKnown[h] && v && typeof v.fingerprint === "string") nextKnown[h] = v;
      await atomicWrite(this.knownFile, { version: 1, hosts: nextKnown });
      this.known = nextKnown;
      return added;
    });
  }
  knownList() {
    return Object.entries(this.known).map(([host, v]) => ({ host, ...v }));
  }
  knownGet(host) {
    return this.known[host];
  }
  trust(host, entry) {
    return this.serial(async () => {
      const next = { ...this.known, [host]: { ...entry, added: new Date().toISOString() } };
      await atomicWrite(this.knownFile, { version: 1, hosts: next });
      this.known = next;
    });
  }
  forget(host) {
    return this.serial(async () => {
      const next = { ...this.known };
      delete next[host];
      await atomicWrite(this.knownFile, { version: 1, hosts: next });
      this.known = next;
      return this.knownList();
    });
  }
}

function safeParse(text) {
  const r = utils.parseKey(text);
  return !(r instanceof Error);
}

module.exports = { Keychain, fingerprintOf };
