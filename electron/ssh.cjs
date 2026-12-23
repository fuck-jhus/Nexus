const { Client, utils } = require("ssh2");
const { detectOs, OS_CMD } = require("./osdetect.cjs");
const { SCAN, cleanCommand, parseScan } = require("./cleanup.cjs");
const { randomUUID } = require("node:crypto");
const path = require("node:path");
const fsp = require("node:fs/promises");
const { StringDecoder } = require("node:string_decoder");
const { fingerprintOf } = require("./keychain.cjs");
const { networkMessage } = require("./probe.cjs");

const AUTH_ERRORS = {
  "All configured authentication methods failed": "El servidor rechazó el usuario o la credencial. Revisa usuario, contraseña o clave.",
};

function agentPath(setting) {
  if (process.platform === "win32") return setting === "pageant" ? "pageant" : "\\\\.\\pipe\\openssh-ssh-agent";
  return process.env.SSH_AUTH_SOCK;
}

function friendly(error) {
  if (!error) return "La conexión SSH falló.";
  if (error.code && /^E[A-Z]+$/.test(error.code)) return networkMessage(error.code);
  if (error.level === "client-authentication") return AUTH_ERRORS[error.message] || "No se pudo iniciar sesión: el servidor rechazó la credencial.";
  if (error.level === "client-timeout") return "El servidor SSH no respondió a tiempo.";
  if (/Timed out while waiting for handshake/.test(error.message)) return "El puerto responde, pero no como un servidor SSH.";
  if (/host key/i.test(error.message)) return error.message;
  return error.message || "La conexión SSH falló.";
}

const NET_CODES = /^(ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ENETDOWN|EHOSTDOWN|EPIPE|EAI_AGAIN|ECONNABORTED)$/;
/** Errors worth retrying on their own: the server is down or still starting (for example after a reboot). */
function retryable(error) {
  if (!error) return false;
  if (error.code && NET_CODES.test(error.code)) return true;
  if (error.level === "client-timeout" || error.level === "client-socket") return true;
  return /Timed out while waiting for handshake|Connection lost before handshake|cerró la conexión SSH|socket hang up/i.test(error.message || "");
}

/**
 * Opens an authenticated ssh2 Client.
 * target: { host, port, username, auth: "password"|"key"|"agent", keyId, secretFor() }
 * ctx: { keychain, settings, prompt(kind, data) -> Promise<any>, onStage(stage) }
 */
async function connect(target, ctx) {
  if (!target.jump) return connectDirect(target, ctx);
  // Jump host: log in to the bastion first, then run the real SSH session inside a channel of it.
  const onStage = ctx.onStage || (() => {});
  onStage("jump");
  const via = await connect(target.jump, { ...ctx, onStage: () => {} }).catch((e) => {
    throw Object.assign(new Error(`Servidor de salto ${target.jump.host}: ${e.message}`), { stage: "jump", retry: e.retry });
  });
  let sock;
  try {
    sock = await new Promise((ok, ko) => via.forwardOut("127.0.0.1", 0, target.host, target.port, (e, s) => (e ? ko(e) : ok(s))));
  } catch (e) {
    via.end();
    throw Object.assign(new Error(`El servidor de salto no pudo llegar a ${target.host}:${target.port} (${e.message}).`), { retry: true });
  }
  try {
    const client = await connectDirect(target, ctx, sock);
    client.on("close", () => via.end());
    return client;
  } catch (e) {
    via.end();
    throw e;
  }
}

function connectDirect(target, ctx, sock = null) {
  return new Promise(async (resolve, reject) => {
    const { keychain, onStage = () => {} } = ctx;
    // Our own 20 s watchdog that pauses while the user answers a question (ssh2's readyTimeout keeps running).
    let timer = null;
    let asking = 0;
    const arm = () => {
      clearTimeout(timer);
      if (!asking && !settled) timer = setTimeout(() => done(Object.assign(new Error("timeout"), { level: "client-timeout" })), ctx.timeout || 20000);
    };
    const open = new Set();
    const prompt = (kind, data) => {
      asking++;
      clearTimeout(timer);
      const q = ctx.prompt(kind, data);
      if (q.pid) open.add(q.pid);
      return q.finally(() => {
        open.delete(q.pid);
        asking--;
        arm();
      });
    };
    const label = `${target.host.includes(":") ? `[${target.host}]` : target.host}:${target.port}`;
    const client = new Client();
    let settled = false;
    // Lets the caller drop a connection that is still starting (tab closed, Cancelar): any open question closes too.
    if (ctx.control) ctx.control.abort = () => done(Object.assign(new Error("Conexión cancelada."), { cancelled: true }));
    const done = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      for (const pid of open) ctx.cancelPrompt?.(pid);
      ctx.log?.(target, err ? "fail" : "ok", err ? friendly(err) : "");
      if (err) {
        client.end();
        reject(Object.assign(new Error(friendly(err)), { stage: err.stage, retry: !err.cancelled && retryable(err), cancelled: !!err.cancelled }));
      } else resolve(value);
    };
    const cfg = {
      host: target.host,
      port: target.port,
      username: target.username,
      readyTimeout: 0,
      ...(sock ? { sock } : {}),
      // A dead link (the server rebooted, the network dropped) is noticed in about 20 s instead of a minute.
      keepaliveInterval: 5000,
      keepaliveCountMax: 4,
      hostVerifier: (key, verify) => {
        const fingerprint = fingerprintOf(key);
        let type = "desconocido";
        const parsed = utils.parseKey(key);
        if (!(parsed instanceof Error)) type = (Array.isArray(parsed) ? parsed[0] : parsed).type;
        const known = keychain.knownGet(label);
        if (known && known.fingerprint === fingerprint) return verify(true);
        onStage("hostkey");
        prompt("hostkey", { host: label, fingerprint, type, previous: known?.fingerprint || null })
          .then(async (ok) => {
            if (known) ctx.log?.(target, ok ? "hostkey-accepted" : "hostkey-rejected", `Antes ${known.fingerprint}, ahora ${fingerprint}`);
            if (ok) await keychain.trust(label, { fingerprint, type });
            if (!ok) client.__rejectedHostKey = true;
            verify(!!ok);
          })
          .catch(() => verify(false));
      },
    };
    if (!target.username) return done(new Error("Falta el usuario SSH."));
    if (target.auth === "agent") {
      cfg.agent = agentPath(ctx.settings?.agent);
      if (!cfg.agent) return done(new Error("No hay un agente SSH disponible en este equipo."));
    }
    // Credentials are asked for only after the host key was accepted (authHandler runs post-handshake).
    let password = target.secret || null;
    const askPassword = async (message) => {
      const v = await prompt("password", { host: label, username: target.username, message });
      if (!v) throw new Error("Se canceló la contraseña.");
      return v;
    };
    const queue =
      target.auth === "key" ? ["publickey"] : target.auth === "agent" ? ["agent"] : ["password", "keyboard-interactive"];
    cfg.authHandler = (methodsLeft, _partial, next) => {
      (async () => {
        while (queue.length) {
          const type = queue.shift();
          const server = type === "agent" ? "publickey" : type;
          if (methodsLeft && !methodsLeft.includes(server)) continue;
          const user = target.username;
          if (type === "agent") return { type, username: user, agent: cfg.agent };
          if (type === "publickey") {
            const m = keychain.material(target.keyId);
            let passphrase;
            if (m.encrypted) {
              passphrase = m.passphrase ?? (await prompt("passphrase", { name: m.name }));
              if (!passphrase) throw new Error("Se canceló la frase de paso.");
            }
            const key = utils.parseKey(m.privateKey, passphrase);
            if (key instanceof Error) throw new Error(/passphrase|decrypt/i.test(key.message) ? "La frase de paso no es correcta." : key.message);
            return { type, username: user, key: Array.isArray(key) ? key[0] : key };
          }
          if (type === "password") {
            password = password || (await askPassword());
            return { type, username: user, password };
          }
          return {
            type,
            username: user,
            prompt: (_n, _i, _l, prompts, finish) => {
              if (!prompts.length) return finish([]);
              if (password && prompts.length === 1 && !prompts[0].echo) return finish([password]);
              Promise.all(prompts.map((q) => askPassword(q.prompt)))
                .then(finish)
                .catch(() => finish([]));
            },
          };
        }
        return false;
      })().then(next, (e) => {
        client.__authError = e;
        next(false);
      });
    };
    client.on("handshake", () => onStage("auth"));
    client.on("ready", () => {
      if (password && password !== target.secret) target.remember?.(password);
      onStage("ready");
      done(null, client);
    });
    client.on("error", (e) => {
      if (client.__rejectedHostKey) e = new Error("Conexión cancelada: no se aceptó la huella del servidor.");
      else if (client.__authError) e = client.__authError;
      done(e);
    });
    client.on("close", () => done(new Error("El servidor cerró la conexión SSH.")));
    onStage("connecting");
    arm();
    try {
      client.connect(cfg);
    } catch (e) {
      done(e);
    }
  });
}

const STATS_CMD =
  "LC_ALL=C; echo '@stat'; head -1 /proc/stat; echo '@mem'; grep -E '^(MemTotal|MemAvailable|SwapTotal|SwapFree):' /proc/meminfo; " +
  "echo '@up'; cat /proc/uptime; echo '@load'; cat /proc/loadavg; echo '@cpus'; nproc 2>/dev/null || grep -c ^processor /proc/cpuinfo; " +
  "echo '@net'; tail -n +3 /proc/net/dev; echo '@df'; df -P -k / 2>/dev/null | tail -1; echo '@who'; whoami; who 2>/dev/null | wc -l; hostname; " +
  "echo '@os'; . /etc/os-release 2>/dev/null && echo \"$PRETTY_NAME\"";

function parseStats(out, prev, at) {
  const sec = {};
  let cur = null;
  for (const line of out.split("\n")) {
    if (line.startsWith("@")) sec[(cur = line.slice(1).trim())] = [];
    else if (cur && line.trim()) sec[cur].push(line.trim());
  }
  if (!sec.stat?.[0]?.startsWith("cpu")) return null;
  const cpu = sec.stat[0].split(/\s+/).slice(1).map(Number);
  const idle = cpu[3] + (cpu[4] || 0);
  const total = cpu.reduce((a, b) => a + b, 0);
  const mem = Object.fromEntries((sec.mem || []).map((l) => [l.split(":")[0], Number(l.split(/\s+/)[1]) * 1024]));
  let rx = 0;
  let tx = 0;
  for (const l of sec.net || []) {
    const [name, rest] = l.split(":");
    if (!rest || name.trim() === "lo") continue;
    const f = rest.trim().split(/\s+/).map(Number);
    rx += f[0];
    tx += f[8];
  }
  const df = (sec.df?.[0] || "").split(/\s+/);
  const raw = { idle, total, rx, tx, at };
  const dt = prev ? (at - prev.at) / 1000 : 0;
  const view = {
    cpu: prev && total > prev.total ? Math.round((1 - (idle - prev.idle) / (total - prev.total)) * 1000) / 10 : null,
    cpus: Number(sec.cpus?.[0]) || null,
    load: (sec.load?.[0] || "").split(" ").slice(0, 3).map(Number),
    memTotal: mem.MemTotal || 0,
    memUsed: mem.MemTotal && mem.MemAvailable != null ? mem.MemTotal - mem.MemAvailable : 0,
    swapTotal: mem.SwapTotal || 0,
    swapUsed: mem.SwapTotal ? mem.SwapTotal - (mem.SwapFree || 0) : 0,
    diskTotal: Number(df[1]) * 1024 || 0,
    diskUsed: Number(df[2]) * 1024 || 0,
    rxRate: prev && dt > 0 ? Math.max(0, (rx - prev.rx) / dt) : null,
    txRate: prev && dt > 0 ? Math.max(0, (tx - prev.tx) / dt) : null,
    uptime: Math.floor(Number((sec.up?.[0] || "0").split(" ")[0])),
    user: sec.who?.[0] || "",
    sessions: Number(sec.who?.[1]) || 0,
    hostname: sec.who?.[2] || "",
    os: sec.os?.[0] || "",
  };
  return { raw, view };
}

// Appends a public key (read from stdin) to ~/.ssh/authorized_keys once, with safe permissions.
const INSTALL_KEY_CMD =
  "umask 077; IFS= read -r KEY || [ -n \"$KEY\" ]; [ -n \"$KEY\" ] || exit 3; mkdir -p ~/.ssh && chmod 700 ~/.ssh && touch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys || exit 4; " +
  "if grep -qF \"$KEY\" ~/.ssh/authorized_keys; then echo NEXO_ALREADY; else " +
  "if [ -s ~/.ssh/authorized_keys ] && [ -n \"$(tail -c1 ~/.ssh/authorized_keys)\" ]; then echo >> ~/.ssh/authorized_keys; fi; " +
  "printf '%s\\n' \"$KEY\" >> ~/.ssh/authorized_keys && echo NEXO_ADDED; fi";

/**
 * Termius-style "export key to host": logs in with the host's current method,
 * adds the key to authorized_keys and then checks that the key alone can log in.
 */
async function installKey(target, keyId, ctx) {
  const key = ctx.keychain.keys.find((k) => k.id === keyId);
  if (!key) throw new Error("Esa clave ya no existe en el llavero.");
  const publicKey = key.publicKey.split(/\s+/).slice(0, 2).join(" ") + " nexo-" + key.name.replace(/[^\w.@-]+/g, "-");
  const client = await connect(target, ctx);
  const out = await new Promise((resolve, reject) => {
    client.exec(INSTALL_KEY_CMD, (err, stream) => {
      if (err) return reject(new Error("El servidor no permitió ejecutar comandos para instalar la clave."));
      let text = "";
      let errText = "";
      stream.on("data", (d) => (text += d));
      stream.stderr.on("data", (d) => (errText += d));
      stream.on("close", (code) => (code === 0 ? resolve(text) : reject(new Error(`No se pudo escribir ~/.ssh/authorized_keys${errText ? `: ${errText.trim()}` : "."}`))));
      stream.end(publicKey + "\n");
    });
  }).finally(() => client.end());
  const already = /NEXO_ALREADY/.test(out);
  let verified = false;
  let verifyError = "";
  try {
    const check = await connect({ ...target, auth: "key", keyId, secret: null, remember: undefined }, ctx);
    check.end();
    verified = true;
  } catch (e) {
    verifyError = e.message;
  }
  return { already, verified, verifyError };
}

/** Runs a command on a second channel and returns its stdout ("" on any failure). */
function capture(client, cmd, ms = 6000) {
  return new Promise((resolve) => {
    let out = "";
    let channel = null;
    const timer = setTimeout(() => {
      try {
        channel?.close();
      } catch {}
      resolve(out);
    }, ms);
    try {
      client.exec(cmd, (err, stream) => {
        if (err) return (clearTimeout(timer), resolve(""));
        channel = stream;
        stream.on("data", (d) => (out += d));
        stream.stderr.on("data", () => {});
        stream.on("close", () => (clearTimeout(timer), resolve(out)));
      });
    } catch {
      clearTimeout(timer);
      resolve("");
    }
  });
}

async function detectRemoteOs(client) {
  const unix = detectOs(await capture(client, OS_CMD));
  if (unix) return unix;
  return detectOs(await capture(client, "ver"));
}

/** Terminal sessions and SFTP browsers over SSH. */
class SshManager {
  constructor(ctx, emit) {
    this.ctx = ctx;
    // Events go to the window and to waiters inside this process (folder transfers wait file by file).
    this.listeners = new Map();
    this.emit = (channel, value) => {
      emit(channel, value);
      for (const fn of [...(this.listeners.get(channel) || [])]) fn(value);
    };
    this.controls = new Map();
    this.shells = new Map();
    this.sftps = new Map();
    /** Terminals still connecting, and those closed before they finished (their connection is dropped on arrival). */
    this.pending = new Set();
    this.cancelled = new Set();
  }
  async openShell(target, { cols = 100, rows = 30, term = "xterm-256color", onOs, timeout } = {}) {
    const id = randomUUID();
    const emit = (stage, extra) => this.emit("ssh:status", { id, stage, ...extra });
    // Return the id immediately; progress arrives through events.
    setImmediate(async () => {
      try {
        this.pending.add(id);
        const control = {};
        this.controls.set(id, control);
        const client = await connect(target, { ...this.ctx, control, ...(timeout ? { timeout } : {}), onStage: (s) => !this.cancelled.has(id) && emit(s) }).finally(() => {
          this.pending.delete(id);
          this.controls.delete(id);
        });
        if (this.cancelled.delete(id)) return client.end();
        client.setNoDelay?.(true);
        const entry = { client, stream: null, exit: null, ended: false };
        this.shells.set(id, entry);
        // Report the end once: either the shell exited (the user typed exit) or the link was lost.
        const end = (lost) => {
          if (entry.ended) return;
          entry.ended = true;
          this.shells.delete(id);
          emit("closed", lost ? { lost: true, message: "Se perdió la conexión con el servidor." } : {});
        };
        client.shell({ term, cols, rows }, (err, stream) => {
          if (err) {
            entry.ended = true;
            this.shells.delete(id);
            emit("error", { message: "El servidor no permitió abrir una terminal.", retry: true });
            return client.end();
          }
          entry.stream = stream;
          emit("open");
          if (onOs) void detectRemoteOs(client).then((os) => os && onOs(os));
          const out = new StringDecoder("utf8");
          const err2 = new StringDecoder("utf8");
          stream.on("data", (d) => this.emit("ssh:data", { id, data: out.write(d) }));
          stream.stderr.on("data", (d) => this.emit("ssh:data", { id, data: err2.write(d) }));
          // exit-status = the shell ended normally; a signal or nothing at all = the server went away (reboot, crash).
          stream.on("exit", (code, signal) => (entry.exit = { code, signal }));
          stream.on("close", () => {
            const normal = entry.exit && typeof entry.exit.code === "number" && !entry.exit.signal;
            end(!normal);
            client.end();
          });
        });
        client.on("close", () => end(true));
      } catch (e) {
        if (this.cancelled.delete(id)) return;
        emit("error", { message: e.message, retry: !!e.retry });
      }
    });
    return { id };
  }
  on(channel, fn) {
    if (!this.listeners.has(channel)) this.listeners.set(channel, new Set());
    this.listeners.get(channel).add(fn);
  }
  off(channel, fn) {
    this.listeners.get(channel)?.delete(fn);
  }
  write(id, data) {
    this.shells.get(id)?.stream?.write(data);
  }
  /** Size of the trash, package cache and logs on the server of a terminal. */
  async cleanupScan(id) {
    const client = this.shells.get(id)?.client;
    if (!client) throw new Error("La terminal ya no está conectada.");
    return parseScan(await capture(client, SCAN, 20000));
  }
  async cleanup(id, items) {
    const client = this.shells.get(id)?.client;
    if (!client) throw new Error("La terminal ya no está conectada.");
    const cmd = cleanCommand(Array.isArray(items) ? items : []);
    if (!cmd) return this.cleanupScan(id);
    if (!/@done/.test(await capture(client, cmd, 120000))) throw new Error("El servidor no terminó la limpieza a tiempo. Vuelve a abrir esta ventana para ver cuánto queda.");
    return this.cleanupScan(id);
  }
  /** Resource snapshot of the server behind a terminal (Linux /proc), like MobaXterm's bottom bar. */
  stats(id) {
    const entry = this.shells.get(id);
    if (!entry?.stream) return Promise.resolve(null);
    if (entry.noStats) return Promise.resolve({ unsupported: true });
    return new Promise((resolve) => {
      let channel = null;
      // Armed before exec: on a half-dead link the server may never even answer the channel request.
      const timer = setTimeout(() => {
        try {
          channel?.close();
        } catch {}
        resolve(null);
      }, 8000);
      entry.client.exec(STATS_CMD, (err, stream) => {
        if (err) return (clearTimeout(timer), resolve(null));
        channel = stream;
        let out = "";
        stream.on("data", (d) => (out += d));
        stream.stderr.on("data", () => {});
        stream.on("close", () => {
          clearTimeout(timer);
          const now = parseStats(out, entry.prevStats, Date.now());
          if (!now) {
            entry.noStats = true;
            return resolve({ unsupported: true });
          }
          entry.prevStats = now.raw;
          resolve(now.view);
        });
      });
    });
  }
  resize(id, cols, rows) {
    this.shells.get(id)?.stream?.setWindow(rows, cols, 0, 0);
  }
  closeShell(id) {
    if (this.pending.has(id)) {
      this.cancelled.add(id);
      // Stop the login now: a password or host-key question for a closed tab must not stay on screen.
      this.controls.get(id)?.abort?.();
    }
    const s = this.shells.get(id);
    this.shells.delete(id);
    s?.stream?.end();
    s?.client.end();
  }

  // ---------- SFTP ----------
  /** Opens SFTP on the connection a terminal already has: no second login. */
  async attachSftp(shellId) {
    const shell = this.shells.get(shellId);
    if (!shell) throw new Error("La terminal ya no está conectada.");
    const { client } = shell;
    const sftp = await new Promise((res, rej) => client.sftp((e, s) => (e ? rej(new Error("El servidor no tiene SFTP activado.")) : res(s))));
    const id = randomUUID();
    const home = await new Promise((res) => sftp.realpath(".", (e, p) => res(e ? "/" : p)));
    this.sftps.set(id, { client, sftp, shared: true });
    const gone = () => {
      if (this.sftps.delete(id)) this.emit("sftp:closed", { id });
    };
    client.once("close", gone);
    sftp.once("close", gone);
    return { id, home };
  }
  async openSftp(target) {
    const client = await connect(target, this.ctx);
    const sftp = await new Promise((res, rej) => client.sftp((e, s) => (e ? rej(new Error("El servidor no tiene SFTP activado.")) : res(s))));
    const id = randomUUID();
    const home = await new Promise((res) => sftp.realpath(".", (e, p) => res(e ? "/" : p)));
    this.sftps.set(id, { client, sftp });
    client.on("close", () => {
      if (this.sftps.delete(id)) this.emit("sftp:closed", { id });
    });
    return { id, home };
  }
  sftp(id) {
    const s = this.sftps.get(id);
    if (!s) throw new Error("La sesión SFTP ya no está abierta.");
    return s.sftp;
  }
  call(id, method, ...args) {
    const sftp = this.sftp(id);
    return new Promise((res, rej) =>
      sftp[method](...args, (err, value) => (err ? rej(new Error(sftpMessage(err))) : res(value))),
    );
  }
  async list(id, dir) {
    const entries = await this.call(id, "readdir", dir);
    return entries
      .filter((e) => e.filename !== "." && e.filename !== "..")
      .map((e) => ({
        name: e.filename,
        dir: e.attrs.isDirectory(),
        link: e.attrs.isSymbolicLink(),
        size: e.attrs.size,
        mtime: e.attrs.mtime * 1000,
        atime: e.attrs.atime * 1000,
        mode: e.longname?.split(/\s+/)[0] || "",
        owner: e.longname?.split(/\s+/)[2] || String(e.attrs.uid ?? ""),
        group: e.longname?.split(/\s+/)[3] || String(e.attrs.gid ?? ""),
      }))
      .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
  }
  /** Extra details SFTP itself does not give: creation time (when the filesystem keeps it) and the file's own type. */
  async details(id, p) {
    const { client } = this.sftps.get(id) || {};
    if (!client) throw new Error("La sesión SFTP ya no está abierta.");
    const q = "'" + String(p).replace(/'/g, "'\\''") + "'";
    const out = await capture(client, `stat -c '%W|%Z' -- ${q} 2>/dev/null; file -b -- ${q} 2>/dev/null`, 5000);
    const [first = "", ...rest] = out.split("\n");
    const [birth, change] = first.split("|").map(Number);
    return { birth: birth > 0 ? birth * 1000 : 0, change: change > 0 ? change * 1000 : 0, kind: rest.join(" ").trim().slice(0, 160) };
  }
  mkdir(id, p) {
    return this.call(id, "mkdir", p);
  }
  rename(id, from, to) {
    return this.call(id, "rename", from, to);
  }
  async remove(id, p, isDir) {
    if (!isDir) return this.call(id, "unlink", p);
    for (const e of await this.list(id, p)) await this.remove(id, path.posix.join(p, e.name), e.dir && !e.link);
    return this.call(id, "rmdir", p);
  }
  transfer(id, kind, local, remote) {
    const sftp = this.sftp(id);
    const tid = randomUUID();
    const name = path.basename(kind === "upload" ? local : remote);
    const method = kind === "upload" ? "fastPut" : "fastGet";
    const [from, to] = kind === "upload" ? [local, remote] : [remote, local];
    let last = 0;
    sftp[method](from, to, {
      step: (done, _chunk, total) => {
        const now = Date.now();
        if (now - last > 150 || done === total) {
          last = now;
          this.emit("sftp:progress", { id, tid, kind, name, done, total });
        }
      },
    }, (err) => this.emit("sftp:progress", { id, tid, kind, name, finished: true, error: err ? sftpMessage(err) : undefined }));
    return { tid, name };
  }
  /** Resolves when one file transfer finishes (rejects with its error). */
  transferWait(id, kind, local, remote) {
    const { tid } = this.transfer(id, kind, local, remote);
    return new Promise((res, rej) => {
      const on = (p) => {
        if (p.tid !== tid || !p.finished) return;
        this.off("sftp:progress", on);
        p.error ? rej(new Error(p.error)) : res();
      };
      this.on("sftp:progress", on);
    });
  }
  /** Copies a file or a whole folder, one file at a time. Errors are reported as progress events. */
  async transferTree(id, kind, local, remote) {
    const name = path.basename(kind === "upload" ? local : remote);
    try {
      if (kind === "upload") {
        const st = await fsp.stat(local);
        if (!st.isDirectory()) return await this.transferWait(id, kind, local, remote).catch(() => {});
        await this.call(id, "mkdir", remote).catch(() => {});
        for (const d of await fsp.readdir(local)) await this.transferTree(id, kind, path.join(local, d), path.posix.join(remote, d));
      } else {
        const st = await this.call(id, "stat", remote);
        if (!st.isDirectory()) return await this.transferWait(id, kind, local, remote).catch(() => {});
        await fsp.mkdir(local, { recursive: true });
        for (const e of await this.list(id, remote)) {
          if (e.link && e.dir) continue;
          await this.transferTree(id, kind, path.join(local, e.name), path.posix.join(remote, e.name));
        }
      }
    } catch (err) {
      this.emit("sftp:progress", { id, tid: randomUUID(), kind, name, finished: true, error: err.message || String(err) });
    }
  }
  closeSftp(id) {
    const s = this.sftps.get(id);
    this.sftps.delete(id);
    // A file panel riding on a terminal's connection only closes its own channel.
    if (s?.shared) s.sftp.end();
    else s?.client.end();
  }
  closeAll() {
    for (const id of [...this.shells.keys()]) this.closeShell(id);
    for (const id of [...this.sftps.keys()]) this.closeSftp(id);
  }
}

function sftpMessage(err) {
  const map = { 2: "No existe ese archivo o carpeta.", 3: "No tienes permiso para hacer eso.", 4: "El servidor no pudo completar la operación." };
  return map[err.code] || err.message || "Error de SFTP.";
}

module.exports = { connect, installKey, SshManager, friendly, parseStats, retryable };
