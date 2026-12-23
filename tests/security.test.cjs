const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { Lock, History, sealBackup, openBackup, AUDIT_CMD, parseAudit, sshdSet } = require("../electron/security.cjs");
const { Keychain } = require("../electron/keychain.cjs");
const { connect } = require("../electron/ssh.cjs");
const { available, startSsh } = require("./ssh-server.cjs");

const hasSh = (() => {
  try {
    execFileSync("sh", ["-c", "true"]);
    return true;
  } catch {
    return false;
  }
})();

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "nexo-sec-"));

test("PIN lock: set, lock, wrong PIN, unlock, survives restart", async () => {
  const dir = tmp();
  const l = new Lock(dir);
  await l.init();
  assert.equal(l.locked, false);
  await assert.rejects(l.setPin("12"), /entre 4 y 64/);
  await l.setPin("2468");
  assert.equal(l.lock().locked, true);
  await assert.rejects(l.unlock("0000"), /PIN incorrecto/);
  assert.equal((await l.unlock("2468")).locked, false);
  const raw = fs.readFileSync(path.join(dir, "lock.json"), "utf8");
  assert.ok(!raw.includes("2468"), "PIN must not be stored in clear");
  const again = new Lock(dir);
  await again.init();
  assert.equal(again.locked, true, "starts locked after restart");
  await assert.rejects(again.setPin("9999", "1111"), /PIN actual/);
  await again.disable("2468");
  assert.equal(again.locked, false);
});

test("PIN lock slows down guessing after 5 misses", async () => {
  const l = new Lock(tmp());
  await l.init();
  await l.setPin("1357");
  l.lock();
  for (let i = 0; i < 5; i++) await assert.rejects(l.unlock("0000"));
  await assert.rejects(l.unlock("1357"), /Espera/);
});

test("backup round-trip with password, wrong password refused", async () => {
  const data = { hosts: [{ id: "x", password: "secreta" }], keys: [{ privateKey: "-----BEGIN" }] };
  const sealed = await sealBackup(data, "contraseña-larga");
  assert.ok(!sealed.includes("secreta") && !sealed.includes("BEGIN"));
  assert.deepEqual(await openBackup(sealed, "contraseña-larga"), data);
  await assert.rejects(openBackup(sealed, "otra-cosa-123"), /no es correcta/);
  await assert.rejects(openBackup("{}", "x"), /no es un respaldo/);
  await assert.rejects(sealBackup(data, "corta"), /al menos 8/);
});

test("keychain export and restore keep keys usable", async () => {
  const vault = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from("e:" + s), decryptString: (b) => b.toString().slice(2) };
  const a = new Keychain(tmp(), vault);
  await a.init();
  await a.generate({ name: "Casa", type: "ed25519" });
  const dump = a.exportAll();
  const b = new Keychain(tmp(), vault);
  await b.init();
  assert.equal(await b.restore(dump), 1);
  assert.equal(b.list()[0].name, "Casa");
  assert.match(b.material(b.list()[0].id).privateKey, /OPENSSH PRIVATE KEY/);
});

test("history keeps the latest 500 events", async () => {
  const h = new History(tmp());
  await h.init();
  for (let i = 0; i < 510; i++) h.add({ kind: "ssh", result: "ok", name: String(i) });
  assert.equal(h.events.length, 500);
  assert.equal(h.events[0].name, "10");
});

const sample = (o = {}) =>
  [
    "@os",
    "ubuntu|debian|Ubuntu 24.04 LTS",
    "@whoami",
    o.uid ?? "0",
    "none",
    "@sshd",
    `permitrootlogin ${o.root ?? "yes"}`,
    `passwordauthentication ${o.pass ?? "yes"}`,
    "port 22",
    "@sshdsrc",
    "effective",
    "@ufw",
    o.ufw ?? "Status: inactive",
    "inactive",
    "@firewalld",
    "inactive",
    "@fail2ban",
    o.f2b ?? "missing",
    "@updates",
    o.updates ?? "apt 12 3",
    "@auto",
    "no",
    "@reboot",
    "yes",
    "@ports",
    "tcp 0.0.0.0:22",
    "tcp 0.0.0.0:3306",
    "tcp 127.0.0.1:5432",
    "udp [::]:53",
    "@uid0",
    "root",
    "@end",
  ].join("\n");

test("audit flags an unprotected server and offers fixes", () => {
  const r = parseAudit(sample(), { auth: "key" });
  const by = Object.fromEntries(r.checks.map((c) => [c.id, c]));
  assert.equal(by.root.status, "bad");
  assert.ok(by.root.fix.command.startsWith("echo ") && by.root.fix.command.endsWith("| base64 -d | sh"));
  assert.equal(by.password.status, "warn");
  assert.ok(by.password.fix.confirm, "switching passwords off asks first");
  assert.equal(by.firewall.status, "bad");
  assert.match(by.firewall.fix.script, /ufw allow 22\/tcp/);
  assert.match(by.firewall.fix.script, /ufw --force enable/);
  assert.equal(by.fail2ban.status, "warn");
  assert.equal(by.updates.status, "bad");
  assert.match(by.updates.title, /12 actualizaciones pendientes, 3 de seguridad/);
  assert.ok(by.reboot.fix.confirm);
  assert.match(by.ports.detail, /22\/tcp, 53\/udp, 3306\/tcp/);
  assert.ok(!by.ports.detail.includes("5432"), "localhost-only ports are not exposed");
  assert.ok(r.score < 50);
});

test("audit never offers to switch off passwords for a password-only host", () => {
  const r = parseAudit(sample(), { auth: "password" });
  const p = r.checks.find((c) => c.id === "password");
  assert.equal(p.fix, undefined);
  assert.equal(p.action, "keychain");
});

test("audit of a hardened server is all green", () => {
  const r = parseAudit(sample({ root: "prohibit-password", pass: "no", ufw: "Status: active", f2b: "active", updates: "apt 0 0" }).replace("@auto\nno", "@auto\nyes").replace("@reboot\nyes", "@reboot\nno").replace("tcp 0.0.0.0:3306\n", "").replace("udp [::]:53\n", ""), { auth: "key" });
  assert.deepEqual(
    r.checks.filter((c) => c.status !== "ok").map((c) => c.id),
    [],
  );
  assert.equal(r.score, 100);
  const sudo = parseAudit(sample({ uid: "1000" }), { auth: "key" });
  assert.ok(sudo.checks.find((c) => c.id === "root").fix.command.endsWith("| sudo sh"));
});

test("generated fix scripts are valid shell", { skip: !hasSh }, () => {
  const f = path.join(tmp(), "fix.sh");
  fs.writeFileSync(f, sshdSet({ PasswordAuthentication: "no", KbdInteractiveAuthentication: "no" }, "ok"));
  execFileSync("sh", ["-n", f]);
  const r = parseAudit(sample(), { auth: "key" });
  assert.ok(r.fixAll && !r.fixAll.script.includes("systemctl reboot"), "fix-all skips steps that need confirmation");
  fs.writeFileSync(f, r.fixAll.script);
  execFileSync("sh", ["-n", f]);
  for (const c of r.checks.filter((c) => c.fix)) {
    fs.writeFileSync(f, c.fix.script);
    execFileSync("sh", ["-n", f]);
  }
});

test("sshd drop-in script really switches passwords off", { skip: process.getuid?.() !== 0 }, () => {
  // Run the script against a throwaway copy of an sshd_config tree.
  const root = tmp();
  fs.mkdirSync(path.join(root, "etc/ssh/sshd_config.d"), { recursive: true });
  fs.writeFileSync(path.join(root, "etc/ssh/sshd_config"), `Include ${path.join(root, "etc/ssh")}/sshd_config.d/*.conf\nPasswordAuthentication yes\n`);
  fs.writeFileSync(path.join(root, "etc/ssh/sshd_config.d/10-nexo.conf"), "PasswordAuthentication yes\n");
  const script = sshdSet({ PasswordAuthentication: "no" }, "ok")
    .replaceAll("/etc/ssh", path.join(root, "etc/ssh"))
    .replace("sshd -t", ":")
    .replace(/systemctl reload.*$/m, ":");
  const out = execFileSync("sh", ["-c", script]).toString();
  assert.match(out, /ok/);
  assert.equal(fs.readFileSync(path.join(root, "etc/ssh/sshd_config.d/10-nexo.conf"), "utf8"), "PasswordAuthentication no\n");
  // Without an Include line the main file is edited in place (with a backup).
  fs.writeFileSync(path.join(root, "etc/ssh/sshd_config"), "#PasswordAuthentication yes\nPort 22\n");
  execFileSync("sh", ["-c", script]);
  assert.equal(fs.readFileSync(path.join(root, "etc/ssh/sshd_config"), "utf8"), "PasswordAuthentication no\nPort 22\n");
  assert.ok(fs.existsSync(path.join(root, "etc/ssh/sshd_config.nexo-bak")));
});

test("real audit runs on an OpenSSH server", { skip: !available() }, async () => {
  const server = await startSsh({ port: 2297 });
  try {
    const keychain = new Keychain(tmp(), { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() });
    await keychain.init();
    const c = await connect({ host: "127.0.0.1", port: server.port, username: server.user, auth: "password", secret: server.password }, { keychain, prompt: async (k) => k === "hostkey" });
    const out = await new Promise((resolve, reject) =>
      c.exec(AUDIT_CMD, (e, st) => {
        if (e) return reject(e);
        let t = "";
        st.on("data", (d) => (t += d)).on("close", () => resolve(t));
        st.stderr.on("data", () => {});
      }),
    );
    c.end();
    const r = parseAudit(out, { auth: "password" });
    assert.ok(r.checks.length >= 6, JSON.stringify(r.checks.map((x) => x.id)));
    assert.equal(r.root, false);
    for (const ch of r.checks) assert.ok(["ok", "warn", "bad", "info"].includes(ch.status));
  } finally {
    server.stop();
  }
});

test("fixes use the server's own package manager", () => {
  const fedora = parseAudit(sample({ updates: "dnf 7 2", ufw: "missing" }).replace("ubuntu|debian|Ubuntu 24.04 LTS", "fedora||Fedora Linux 41"), { auth: "key" });
  const f = Object.fromEntries(fedora.checks.map((c) => [c.id, c]));
  assert.match(f.updates.fix.script, /^dnf -y upgrade/);
  assert.match(f.fail2ban.fix.script, /dnf install -y fail2ban/);
  assert.match(f.firewall.fix.script, /firewall-cmd --permanent --add-port=22\/tcp/);
  const arch = parseAudit(sample({ updates: "pacman 4 0", ufw: "missing" }).replace("ubuntu|debian|Ubuntu 24.04 LTS", "arch||Arch Linux"), { auth: "key" });
  const a = Object.fromEntries(arch.checks.map((c) => [c.id, c]));
  assert.match(a.updates.fix.script, /pacman -Syu --noconfirm/);
  assert.match(a.fail2ban.fix.script, /pacman -Sy --noconfirm --needed fail2ban/);
  assert.match(a.firewall.fix.script, /pacman -Sy --noconfirm --needed ufw/);
  assert.match(a.updates.detail, /pacman/);
});
