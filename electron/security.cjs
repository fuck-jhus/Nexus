const { randomBytes, scrypt, timingSafeEqual, createCipheriv, createDecipheriv, randomUUID } = require("node:crypto");
const { readFile, writeFile, mkdir, rename } = require("node:fs/promises");
const path = require("node:path");

const kdf = (secret, salt, N = 2 ** 15) =>
  new Promise((ok, ko) => scrypt(secret, salt, 32, { N, r: 8, p: 1, maxmem: 128 * N * 8 * 2 }, (e, k) => (e ? ko(e) : ok(k))));

async function atomicWrite(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, typeof data === "string" ? data : JSON.stringify(data, null, 2), { mode: 0o600 });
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

/** App lock with a PIN (scrypt hash) and an idle timeout. Main refuses IPC while locked. */
class Lock {
  constructor(directory) {
    this.file = path.join(directory, "lock.json");
    this.config = { enabled: false, minutes: 10 };
    this.locked = false;
    this.failures = 0;
    this.blockedUntil = 0;
  }
  async init() {
    const c = await readJson(this.file, {});
    if (c.enabled && c.salt && c.hash) this.config = { enabled: true, salt: c.salt, hash: c.hash, minutes: Number.isInteger(c.minutes) ? c.minutes : 10 };
    this.locked = this.config.enabled;
  }
  info() {
    return { enabled: this.config.enabled, minutes: this.config.minutes, locked: this.locked };
  }
  static checkPin(pin) {
    if (typeof pin !== "string" || pin.length < 4 || pin.length > 64) throw new Error("El PIN debe tener entre 4 y 64 caracteres.");
  }
  async setPin(pin, current) {
    Lock.checkPin(pin);
    if (this.config.enabled && !(await this.matches(current))) throw new Error("El PIN actual no es correcto.");
    const salt = randomBytes(16);
    const hash = await kdf(pin, salt);
    this.config = { enabled: true, salt: salt.toString("base64"), hash: hash.toString("base64"), minutes: this.config.minutes || 10 };
    await atomicWrite(this.file, this.config);
    return this.info();
  }
  async disable(current) {
    if (this.config.enabled && !(await this.matches(current))) throw new Error("El PIN no es correcto.");
    this.config = { enabled: false, minutes: this.config.minutes };
    this.locked = false;
    await atomicWrite(this.file, this.config);
    return this.info();
  }
  async setMinutes(minutes) {
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 240) throw new Error("Tiempo no válido.");
    this.config.minutes = minutes;
    await atomicWrite(this.file, this.config);
    return this.info();
  }
  async matches(pin) {
    if (!this.config.enabled) return true;
    if (typeof pin !== "string") return false;
    const hash = await kdf(pin, Buffer.from(this.config.salt, "base64"));
    return timingSafeEqual(hash, Buffer.from(this.config.hash, "base64"));
  }
  lock() {
    if (this.config.enabled) this.locked = true;
    return this.info();
  }
  async unlock(pin) {
    const wait = this.blockedUntil - Date.now();
    if (wait > 0) throw new Error(`Demasiados intentos. Espera ${Math.ceil(wait / 1000)} s.`);
    if (await this.matches(pin)) {
      this.failures = 0;
      this.locked = false;
      return this.info();
    }
    this.failures++;
    // After 5 misses, wait 30 s, doubling up to 15 minutes.
    if (this.failures >= 5) this.blockedUntil = Date.now() + Math.min(15 * 60, 30 * 2 ** (this.failures - 5)) * 1000;
    throw new Error(this.failures >= 5 ? "PIN incorrecto. Espera un momento antes de volver a intentarlo." : "PIN incorrecto.");
  }
}

/** Password-protected backup: scrypt + AES-256-GCM over JSON. */
const MAGIC = "nexo-backup-v1";
async function sealBackup(data, password) {
  if (typeof password !== "string" || password.length < 8) throw new Error("La contraseña del respaldo debe tener al menos 8 caracteres.");
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await kdf(password, salt, 2 ** 16);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(JSON.stringify(data), "utf8"), c.final()]);
  return JSON.stringify({ format: MAGIC, kdf: "scrypt-N65536", salt: salt.toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: body.toString("base64") });
}
async function openBackup(text, password) {
  let box;
  try {
    box = JSON.parse(text);
  } catch {
    throw new Error("Ese archivo no es un respaldo de Nexus.");
  }
  if (box?.format !== MAGIC) throw new Error("Ese archivo no es un respaldo de Nexus.");
  const key = await kdf(String(password || ""), Buffer.from(box.salt, "base64"), 2 ** 16);
  try {
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(box.iv, "base64"));
    d.setAuthTag(Buffer.from(box.tag, "base64"));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(box.data, "base64")), d.final()]).toString("utf8"));
  } catch {
    throw new Error("La contraseña del respaldo no es correcta o el archivo está dañado.");
  }
}

/** Connection history (last 500 events). */
class History {
  constructor(directory) {
    this.file = path.join(directory, "history.json");
    this.events = [];
    this.queue = Promise.resolve();
  }
  async init() {
    const d = await readJson(this.file, {});
    this.events = Array.isArray(d.events) ? d.events.slice(-500) : [];
  }
  add(event) {
    const e = { id: randomUUID(), at: Date.now(), ...event };
    this.events = [...this.events, e].slice(-500);
    this.queue = this.queue.then(() => atomicWrite(this.file, { version: 1, events: this.events })).catch(() => {});
    return e;
  }
  clear() {
    this.events = [];
    this.queue = this.queue.then(() => atomicWrite(this.file, { version: 1, events: [] })).catch(() => {});
  }
}

// ---------- Server security review ----------

/** How each package manager installs and upgrades, so fixes match the server's system. */
const PM = {
  apt: { name: "apt", install: (p) => `apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y ${p}`, upgrade: "apt-get update && DEBIAN_FRONTEND=noninteractive apt-get -y upgrade" },
  dnf: { name: "dnf", install: (p) => `dnf install -y ${p}`, upgrade: "dnf -y upgrade", epel: "dnf install -y epel-release || true" },
  yum: { name: "yum", install: (p) => `yum install -y ${p}`, upgrade: "yum -y update", epel: "yum install -y epel-release || true" },
  zypper: { name: "zypper", install: (p) => `zypper --non-interactive install ${p}`, upgrade: "zypper --non-interactive refresh && zypper --non-interactive update" },
  pacman: { name: "pacman", install: (p) => `pacman -Sy --noconfirm --needed ${p}`, upgrade: "pacman -Syu --noconfirm" },
  apk: { name: "apk", install: (p) => `apk add ${p}`, upgrade: "apk update && apk upgrade" },
};

const AUDIT_CMD = [
  "LC_ALL=C; export LC_ALL",
  "S=''; [ \"$(id -u)\" = 0 ] || { sudo -n true 2>/dev/null && S='sudo -n'; }",
  "echo '@os'; . /etc/os-release 2>/dev/null; echo \"$ID|$ID_LIKE|$PRETTY_NAME\"",
  "echo '@whoami'; id -u; echo \"${S:-none}\"",
  "echo '@sshd'; ($S sshd -T 2>/dev/null || cat /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*.conf 2>/dev/null) | grep -iE '^[[:space:]]*(permitrootlogin|passwordauthentication|kbdinteractiveauthentication|port|pubkeyauthentication)[[:space:]]' | tr 'A-Z' 'a-z'",
  "echo '@sshdsrc'; $S sshd -T >/dev/null 2>&1 && echo effective || echo files",
  "echo '@ufw'; command -v ufw >/dev/null && { $S ufw status 2>/dev/null | head -1; systemctl is-active ufw 2>/dev/null; } || echo missing",
  "echo '@firewalld'; systemctl is-active firewalld 2>/dev/null || echo inactive",
  "echo '@fail2ban'; command -v fail2ban-client >/dev/null && systemctl is-active fail2ban 2>/dev/null || echo missing",
  "echo '@updates'; if command -v apt-get >/dev/null; then apt-get -s -o Debug::NoLocking=1 upgrade 2>/dev/null | grep '^Inst' | awk 'BEGIN{a=0;s=0}{a++; if ($0 ~ /ecurity/) s++}END{print \"apt\",a,s}'; elif command -v dnf >/dev/null; then echo dnf $(dnf -q check-update 2>/dev/null | grep -c '^[a-zA-Z0-9]') $(dnf -q updateinfo list --security 2>/dev/null | grep -c .); elif command -v yum >/dev/null; then echo yum $(yum -q check-update 2>/dev/null | grep -c '^[a-zA-Z0-9]') 0; elif command -v zypper >/dev/null; then echo zypper $(zypper -q lu 2>/dev/null | grep -c '^v ') $(zypper -q lp --category security 2>/dev/null | grep -c '| needed'); elif command -v pacman >/dev/null; then echo pacman $( (checkupdates 2>/dev/null || pacman -Qu 2>/dev/null) | grep -c .) 0; elif command -v apk >/dev/null; then echo apk $(apk version -l '<' 2>/dev/null | tail -n +2 | grep -c .) 0; else echo none 0 0; fi",
  "echo '@auto'; if command -v apt-get >/dev/null; then dpkg -s unattended-upgrades 2>/dev/null | grep -q 'Status: install ok' && echo yes || echo no; elif command -v dnf >/dev/null; then systemctl is-enabled dnf-automatic.timer 2>/dev/null | grep -q enabled && echo yes || echo no; elif command -v yum >/dev/null; then systemctl is-enabled yum-cron 2>/dev/null | grep -q enabled && echo yes || echo no; else echo unknown; fi",
  "echo '@reboot'; [ -f /var/run/reboot-required ] && echo yes || echo no",
  "echo '@ports'; (ss -tulnH 2>/dev/null || netstat -tuln 2>/dev/null | tail -n +3) | awk '{print $1, $5}'",
  "echo '@uid0'; awk -F: '$3==0{print $1}' /etc/passwd",
  "echo '@end'",
].join("; ");

function sections(out) {
  const sec = {};
  let cur = null;
  for (const raw of out.split("\n")) {
    const line = raw.trim();
    if (/^@\w+$/.test(line)) sec[(cur = line.slice(1))] = [];
    else if (cur && line) sec[cur].push(line);
  }
  return sec;
}

/** Shell script → one line run in the user's terminal, as root (sudo asks for the password there). */
function asRoot(script, root) {
  const b64 = Buffer.from(script, "utf8").toString("base64");
  return `echo ${b64} | base64 -d | ${root ? "sh" : "sudo sh"}`;
}

function sshdSet(pairs, reloadMsg) {
  const lines = Object.entries(pairs).map(([k, v]) => `${k} ${v}`);
  return [
    "set -e",
    "f=/etc/ssh/sshd_config",
    `if grep -qiE '^[[:space:]]*Include[[:space:]]+/etc/ssh/sshd_config.d' "$f"; then`,
    "  mkdir -p /etc/ssh/sshd_config.d",
    `  touch /etc/ssh/sshd_config.d/10-nexo.conf`,
    ...Object.keys(pairs).map((k) => `  sed -i '/^${k}[[:space:]]/Id' /etc/ssh/sshd_config.d/10-nexo.conf`),
    ...lines.map((l) => `  echo '${l}' >> /etc/ssh/sshd_config.d/10-nexo.conf`),
    "else",
    '  cp "$f" "$f.nexo-bak"',
    ...Object.entries(pairs).map(([k, v]) => `  sed -i -E 's/^[[:space:]]*#?[[:space:]]*${k}[[:space:]].*/${k} ${v}/I' "$f"; grep -qiE '^${k}[[:space:]]' "$f" || echo '${k} ${v}' >> "$f"`),
    "fi",
    "sshd -t",
    "systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || service ssh reload",
    `echo '${reloadMsg}'`,
  ].join("\n");
}

/**
 * Turns the audit output into checks. host: { auth } so the password switch-off
 * is only offered when this host already logs in without a password.
 */
function parseAudit(out, host) {
  const s = sections(out);
  if (!s.end) throw new Error("El servidor no devolvió la revisión completa. ¿Es un servidor Linux?");
  const [id = "", like = "", pretty = ""] = (s.os?.[0] || "").split("|");
  const debian = /debian|ubuntu/.test(`${id} ${like}`);
  const rhel = /rhel|fedora|centos|rocky|alma/.test(`${id} ${like}`);
  const pkg = PM[(s.updates?.[0] || "").split(/\s+/)[0]] || (debian ? PM.apt : rhel ? PM.dnf : null);
  const useFirewalld = !!pkg && (rhel || /suse/.test(`${id} ${like}`) || ["dnf", "yum", "zypper"].includes(pkg.name));
  const root = s.whoami?.[0] === "0";
  const canSudo = root || s.whoami?.[1] !== "none";
  const sshd = Object.fromEntries((s.sshd || []).map((l) => l.split(/\s+/)).map(([k, v]) => [k, v]).reverse());
  // With raw files the first value wins in sshd, so reverse() keeps the first occurrence.
  const effective = s.sshdsrc?.[0] === "effective";
  const port = Number(sshd.port) || 22;
  const checks = [];
  const add = (c) => checks.push(c);
  const fix = (label, script, extra = {}) => ({ label, command: asRoot(script, root), script, ...extra });

  const rootLogin = sshd.permitrootlogin || (effective ? "" : "prohibit-password");
  add(
    rootLogin === "yes"
      ? {
          id: "root",
          status: "bad",
          title: "root puede entrar con contraseña",
          detail: "Es lo primero que prueban los bots. Con el arreglo, root solo podrá entrar con clave SSH.",
          fix: fix("Solo con clave", sshdSet({ PermitRootLogin: "prohibit-password" }, "Listo: root ya no puede entrar con contraseña.")),
        }
      : { id: "root", status: "ok", title: "root no puede entrar con contraseña", detail: `PermitRootLogin ${rootLogin || "por defecto"}.` },
  );

  const pass = sshd.passwordauthentication || "yes";
  if (pass === "no") add({ id: "password", status: "ok", title: "Entrar con contraseña está desactivado", detail: "Solo se puede entrar con claves SSH." });
  else if (host.auth === "password")
    add({
      id: "password",
      status: "warn",
      title: "Se puede entrar con contraseña",
      detail: "Para desactivarlo sin quedarte fuera, primero instala una clave de tu llavero en este servidor y haz que el equipo la use.",
      action: "keychain",
    });
  else
    add({
      id: "password",
      status: "warn",
      title: "Se puede entrar con contraseña",
      detail: "Este equipo ya entra con clave (Nexus lo acaba de comprobar), así que puedes desactivar las contraseñas sin quedarte fuera.",
      fix: fix("Desactivar contraseñas", sshdSet({ PasswordAuthentication: "no", KbdInteractiveAuthentication: "no" }, "Listo: ya no se puede entrar con contraseña."), { confirm: "Después de esto solo podrás entrar con tu clave SSH. Nexus ya comprobó que tu clave funciona. ¿Continuar?" }),
    });

  const ufwLine = (s.ufw || []).join(" ").toLowerCase();
  const firewalld = s.firewalld?.[0] === "active";
  const ufwOn = /status: active/.test(ufwLine) || (!/status:/.test(ufwLine) && /\bactive\b/.test(ufwLine) && !/inactive/.test(ufwLine));
  if (ufwOn || firewalld) add({ id: "firewall", status: "ok", title: "El firewall está activo", detail: firewalld ? "firewalld" : "ufw" });
  else
    add({
      id: "firewall",
      status: "bad",
      title: "No hay firewall activo",
      detail: `Todos los puertos que abra un programa quedan expuestos a Internet. El arreglo activa ${useFirewalld ? "firewalld" : "ufw"} y deja abierto el SSH (puerto ${port}) para no cortarte.`,
      fix: useFirewalld
        ? fix("Activar firewall", [pkg.install("firewalld"), "systemctl enable --now firewalld", `firewall-cmd --permanent --add-port=${port}/tcp`, "firewall-cmd --reload", "firewall-cmd --list-all"].join("\n"))
        : pkg || !/^missing/.test(ufwLine)
          ? fix("Activar firewall", [/^missing/.test(ufwLine) ? pkg.install("ufw") : ":", `ufw allow ${port}/tcp`, "ufw --force enable", "ufw status verbose"].join("\n"))
          : undefined,
    });

  const f2b = s.fail2ban?.[0];
  if (f2b === "active") add({ id: "fail2ban", status: "ok", title: "fail2ban bloquea los ataques de contraseña", detail: "Las IP que fallan muchas veces quedan bloqueadas un rato." });
  else
    add({
      id: "fail2ban",
      status: "warn",
      title: f2b === "missing" ? "fail2ban no está instalado" : "fail2ban está detenido",
      detail: "Bloquea automáticamente las IP que intentan adivinar contraseñas por SSH.",
      fix: pkg
        ? fix(
            f2b === "missing" ? "Instalar fail2ban" : "Activar fail2ban",
            [f2b === "missing" && pkg.epel, f2b === "missing" && pkg.install("fail2ban"), pkg.name === "apk" ? "rc-update add fail2ban && rc-service fail2ban start" : "systemctl enable --now fail2ban", "fail2ban-client status sshd || fail2ban-client status"].filter(Boolean).join("\n"),
          )
        : undefined,
    });

  const [pm = "none", total = "0", security = "0"] = (s.updates?.[0] || "").split(/\s+/);
  const n = Number(total) || 0;
  const sec = Number(security) || 0;
  if (n === 0) add({ id: "updates", status: "ok", title: "El sistema está al día", detail: pm === "none" ? "No se pudo consultar el gestor de paquetes." : "No hay actualizaciones pendientes." });
  else
    add({
      id: "updates",
      status: sec > 0 ? "bad" : "warn",
      title: `${n} actualizacion${n === 1 ? "" : "es"} pendiente${n === 1 ? "" : "s"}${sec ? `, ${sec} de seguridad` : ""}`,
      detail: `Instalarlas cierra fallos conocidos. Se instalan con ${PM[pm]?.name ?? pm}. Puede tardar unos minutos.`,
      fix: PM[pm] ? fix("Actualizar ahora", PM[pm].upgrade) : undefined,
    });

  const auto = s.auto?.[0];
  if (auto === "yes") add({ id: "auto", status: "ok", title: "Las actualizaciones de seguridad se instalan solas", detail: "" });
  else if (auto === "no")
    add({
      id: "auto",
      status: "warn",
      title: "Las actualizaciones automáticas están apagadas",
      detail: "Con ellas, los parches de seguridad se instalan cada día sin que tengas que entrar.",
      fix: pm === "apt" ? fix("Activar", "apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y unattended-upgrades\necho 'APT::Periodic::Update-Package-Lists \"1\";' > /etc/apt/apt.conf.d/20auto-upgrades\necho 'APT::Periodic::Unattended-Upgrade \"1\";' >> /etc/apt/apt.conf.d/20auto-upgrades\necho 'Listo: actualizaciones automáticas activadas.'") : pm === "dnf" ? fix("Activar", "dnf install -y dnf-automatic\nsed -i 's/^apply_updates.*/apply_updates = yes/' /etc/dnf/automatic.conf\nsystemctl enable --now dnf-automatic.timer") : pm === "yum" ? fix("Activar", "yum install -y yum-cron\nsed -i 's/^apply_updates.*/apply_updates = yes/' /etc/yum/yum-cron.conf\nsystemctl enable --now yum-cron") : undefined,
    });

  if (s.reboot?.[0] === "yes")
    add({ id: "reboot", status: "warn", title: "Falta reiniciar", detail: "Algunas actualizaciones (por ejemplo del kernel) no se aplican hasta reiniciar. Se cortará la conexión un minuto.", fix: fix("Reiniciar", "systemctl reboot", { confirm: "El servidor se reiniciará y todas las conexiones se cortarán un momento. ¿Reiniciar ahora?" }) });

  const exposed = new Map();
  for (const line of s.ports || []) {
    const [proto, addr] = line.split(/\s+/);
    if (!addr) continue;
    const m = /^(.*)[:.](\d+)$/.exec(addr);
    if (!m) continue;
    const host_ = m[1].replace(/^\[|\]$/g, "").replace(/%.*$/, "");
    if (/^(127\.|::1$|localhost)/.test(host_)) continue;
    const p = Number(m[2]);
    exposed.set(`${p}/${proto.startsWith("udp") ? "udp" : "tcp"}`, p);
  }
  const list = [...exposed.keys()].sort((a, b) => parseInt(a) - parseInt(b));
  const others = list.filter((x) => x !== `${port}/tcp`);
  add({
    id: "ports",
    status: others.length === 0 ? "ok" : "info",
    title: others.length === 0 ? "Solo el SSH escucha hacia Internet" : `${list.length} puertos escuchan hacia Internet`,
    detail: list.length ? `${list.join(", ")}. Si alguno no lo usas, ciérralo en el firewall o apaga el programa.` : "No se pudieron leer los puertos.",
  });

  const uid0 = (s.uid0 || []).filter((u) => u !== "root");
  if (uid0.length) add({ id: "uid0", status: "bad", title: "Hay otros usuarios con permisos de root", detail: `${uid0.join(", ")} tiene${uid0.length > 1 ? "n" : ""} UID 0. Si no los creaste tú, revisa el servidor: puede estar comprometido.` });

  if (!root && !canSudo) for (const c of checks) if (c.fix) c.fix.note = "Te pedirá la contraseña de sudo en la terminal.";
  const safe = checks.filter((c) => c.fix && !c.fix.confirm);
  const fixAll =
    safe.length > 1
      ? { label: `Arreglar ${safe.length} cosas`, script: safe.map((c) => `echo '== ${c.title.replace(/'/g, "")} =='\n(\n${c.fix.script}\n) || echo 'No se pudo completar este paso.'`).join("\n"), command: "" }
      : undefined;
  if (fixAll) fixAll.command = asRoot(fixAll.script, root);
  const score = Math.max(0, 100 - checks.reduce((a, c) => a + (c.status === "bad" ? 25 : c.status === "warn" ? 10 : 0), 0));
  return { os: pretty, root, checks, score, partial: !effective && !root, fixAll };
}

module.exports = { Lock, History, sealBackup, openBackup, AUDIT_CMD, parseAudit, asRoot, sshdSet };
