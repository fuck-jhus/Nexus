const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Keychain } = require("../electron/keychain.cjs");
const { SshManager, connect } = require("../electron/ssh.cjs");
const { available, startSsh } = require("./ssh-server.cjs");
const vnc = require("./vnc-server.cjs");
const { Bridge, ORIGIN } = require("../electron/bridge.cjs");
const WebSocket = require("ws");

const vault = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from("enc:" + s),
  decryptString: (b) => b.toString().slice(4),
};
const skip = !available();
let server, keychain, ctx, prompts;

test.before(async () => {
  if (skip) return;
  server = await startSsh();
  keychain = new Keychain(fs.mkdtempSync(path.join(os.tmpdir(), "nexo-kc-")), vault);
  await keychain.init();
  prompts = [];
  ctx = { keychain, settings: {}, prompt: async (kind, data) => (prompts.push({ kind, ...data }), kind === "hostkey" ? true : null) };
});
test.after(() => server?.stop());

const target = (extra) => ({ host: "127.0.0.1", port: server.port, username: server.user, ...extra });

test("password login asks to trust the host key once", { skip }, async () => {
  const c = await connect(target({ auth: "password", secret: server.password }), ctx);
  c.end();
  assert.equal(prompts.filter((p) => p.kind === "hostkey").length, 1);
  assert.equal(prompts[0].fingerprint, server.hostFingerprint);
  const c2 = await connect(target({ auth: "password", secret: server.password }), ctx);
  c2.end();
  assert.equal(prompts.filter((p) => p.kind === "hostkey").length, 1, "known host should not prompt again");
});

test("changed host key is refused unless accepted", { skip }, async () => {
  await keychain.trust(`127.0.0.1:${server.port}`, { fingerprint: "SHA256:otra", type: "ssh-ed25519" });
  const refuse = { ...ctx, prompt: async (kind, d) => (kind === "hostkey" ? (assert.equal(d.previous, "SHA256:otra"), false) : null) };
  await assert.rejects(connect(target({ auth: "password", secret: server.password }), refuse), /huella/);
  await keychain.trust(`127.0.0.1:${server.port}`, { fingerprint: server.hostFingerprint, type: "ssh-ed25519" });
});

test("wrong password gives a clear message", { skip }, async () => {
  await assert.rejects(connect(target({ auth: "password", secret: "mal" }), ctx), /rechazó/);
});

test("missing password is requested", { skip }, async () => {
  const ask = { ...ctx, prompt: async (kind) => (kind === "password" ? server.password : true) };
  (await connect(target({ auth: "password" }), ask)).end();
});

test("generated ed25519 key with passphrase logs in", { skip }, async () => {
  const keys = await keychain.generate({ name: "Portátil", type: "ed25519", passphrase: "frase secreta" });
  const k = keys.at(-1);
  assert.equal(k.hasPassphrase, true);
  assert.match(k.fingerprint, /^SHA256:/);
  server.authorize(k.publicKey);
  (await connect(target({ auth: "key", keyId: k.id }), ctx)).end();
});

test("imported RSA key and PPK/OpenSSH parsing", { skip }, async () => {
  const { execFileSync } = require("node:child_process");
  const f = path.join(os.tmpdir(), `nexo-rsa-${Date.now()}`);
  execFileSync("ssh-keygen", ["-q", "-t", "rsa", "-b", "3072", "-N", "", "-f", f]);
  const keys = await keychain.importKey({ name: "RSA", privateKey: fs.readFileSync(f, "utf8") });
  server.authorize(fs.readFileSync(f + ".pub", "utf8"));
  (await connect(target({ auth: "key", keyId: keys.at(-1).id }), ctx)).end();
  await assert.rejects(keychain.importKey({ privateKey: fs.readFileSync(f, "utf8") }), /ya está/);
  await assert.rejects(keychain.importKey({ privateKey: fs.readFileSync(f + ".pub", "utf8") }), /pública|válida/);
});

test("terminal shell runs commands", { skip }, async () => {
  const events = [];
  const mgr = new SshManager(ctx, (ch, v) => events.push([ch, v]));
  const { id } = await mgr.openShell(target({ auth: "password", secret: server.password }), { cols: 80, rows: 24 });
  const until = async (fn, ms = 8000) => {
    const end = Date.now() + ms;
    while (!fn()) {
      if (Date.now() > end) throw new Error("timeout " + JSON.stringify(events.slice(-5)));
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  await until(() => events.some(([c, v]) => c === "ssh:status" && v.stage === "open"));
  mgr.write(id, "echo ñandú-$((40+2))\n");
  await until(() => events.filter(([c]) => c === "ssh:data").map(([, v]) => v.data).join("").includes("ñandú-42"));
  mgr.resize(id, 120, 40);
  mgr.closeShell(id);
});

test("SFTP list, upload, download, rename, delete", { skip }, async () => {
  const events = [];
  const mgr = new SshManager(ctx, (ch, v) => events.push([ch, v]));
  const { id, home } = await mgr.openSftp(target({ auth: "password", secret: server.password }));
  assert.equal(home, server.home);
  await mgr.mkdir(id, `${home}/carpeta`);
  const local = path.join(os.tmpdir(), "nexo-up.txt");
  fs.writeFileSync(local, "hola sftp");
  mgr.transfer(id, "upload", local, `${home}/carpeta/subido.txt`);
  const wait = async () => {
    const end = Date.now() + 8000;
    while (!events.some(([c, v]) => c === "sftp:progress" && v.finished)) {
      if (Date.now() > end) throw new Error("transfer timeout");
      await new Promise((r) => setTimeout(r, 50));
    }
    const done = events.find(([c, v]) => c === "sftp:progress" && v.finished)[1];
    events.length = 0;
    assert.equal(done.error, undefined);
  };
  await wait();
  assert.deepEqual((await mgr.list(id, `${home}/carpeta`)).map((e) => e.name), ["subido.txt"]);
  await mgr.rename(id, `${home}/carpeta/subido.txt`, `${home}/carpeta/otro.txt`);
  const back = path.join(os.tmpdir(), "nexo-down.txt");
  mgr.transfer(id, "download", back, `${home}/carpeta/otro.txt`);
  await wait();
  assert.equal(fs.readFileSync(back, "utf8"), "hola sftp");
  await mgr.remove(id, `${home}/carpeta`, true);
  assert.ok(!(await mgr.list(id, home)).some((e) => e.name === "carpeta"));
  await assert.rejects(mgr.list(id, "/no/existe"), /No existe/);
  mgr.closeSftp(id);
});

test("folder upload copies one file at a time and all of them arrive", { skip }, async () => {
  const events = [];
  const mgr = new SshManager(ctx, (ch, v) => events.push([ch, v]));
  const { id, home } = await mgr.openSftp(target({ auth: "password", secret: server.password }));
  const src = fs.mkdtempSync(path.join(os.tmpdir(), "nexo-tree-"));
  fs.mkdirSync(path.join(src, "sub"));
  for (const n of ["a.txt", "b.txt", "sub/c.txt"]) fs.writeFileSync(path.join(src, n), n.repeat(5000));
  await mgr.transferTree(id, "upload", src, `${home}/arbol`);
  // Sequential: every file finished before the next one started.
  const prog = events.filter(([c]) => c === "sftp:progress").map(([, v]) => v);
  const order = [];
  for (const p of prog) if (order[order.length - 1] !== p.tid) order.push(p.tid);
  assert.equal(new Set(order).size, order.length, "transfers interleaved");
  assert.equal(prog.filter((p) => p.finished && !p.error).length, 3);
  assert.deepEqual((await mgr.list(id, `${home}/arbol`)).map((e) => e.name), ["sub", "a.txt", "b.txt"]);
  await mgr.remove(id, `${home}/arbol`, true);
  mgr.closeSftp(id);
});

test("closing a terminal while it asks for a password drops the question", { skip }, async () => {
  const events = [];
  let asked;
  const cancelled = [];
  const ask = {
    ...ctx,
    prompt: (kind) => {
      if (kind === "hostkey") return Promise.resolve(true);
      const p = new Promise(() => {});
      p.pid = "q1";
      asked = true;
      return p;
    },
    cancelPrompt: (pid) => cancelled.push(pid),
  };
  const mgr = new SshManager(ask, (ch, v) => events.push([ch, v]));
  const { id } = await mgr.openShell(target({ auth: "password" }));
  const end = Date.now() + 8000;
  while (!asked) {
    if (Date.now() > end) throw new Error("never asked");
    await new Promise((r) => setTimeout(r, 50));
  }
  mgr.closeShell(id);
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(cancelled, ["q1"]);
  assert.ok(!events.some(([, v]) => v.stage === "error"), "a cancelled terminal reports nothing");
});

test("VNC through an SSH tunnel", { skip: skip || !vnc.available() }, async () => {
  const v = await vnc.startServer({ display: 94, port: 5994 });
  const events = [];
  const bridge = new Bridge((e) => events.push(e), {
    tunnel: async (spec, onStage) => {
      const client = await connect(spec, { ...ctx, onStage });
      const stream = await new Promise((res, rej) => client.forwardOut("127.0.0.1", 0, spec.forward.host, spec.forward.port, (e, s) => (e ? rej(e) : res(s))));
      return { client, stream };
    },
  });
  await bridge.start();
  try {
    const { url } = bridge.open("127.0.0.1", 5994, { ...target({ auth: "password", secret: server.password }), forward: { host: "127.0.0.1", port: 5994 } });
    const ws = new WebSocket(url, { origin: ORIGIN });
    const got = await new Promise((resolve, reject) => {
      ws.on("message", (d) => resolve(d.toString()));
      ws.on("error", reject);
      setTimeout(() => reject(new Error("sin datos " + JSON.stringify(events))), 10000);
    });
    assert.match(got, /^RFB 003\.00\d/);
    assert.ok(events.some((e) => e.stage === "ssh-ready"));
    ws.close();
  } finally {
    await bridge.stop();
    v.stop();
  }
});

test("PuTTY .ppk v3 with passphrase logs in", { skip: skip || !require("./vnc-server.cjs") || (() => { try { require("node:child_process").execFileSync("which", ["puttygen"], { stdio: "ignore" }); return false; } catch { return true; } })() }, async () => {
  const { execFileSync } = require("node:child_process");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nexo-ppk-"));
  fs.writeFileSync(path.join(dir, "pw"), "clave ppk\n");
  execFileSync("puttygen", ["-t", "ed25519", "-o", path.join(dir, "k.ppk"), "--new-passphrase", path.join(dir, "pw"), "-q"]);
  execFileSync("puttygen", [path.join(dir, "k.ppk"), "-O", "public-openssh", "-o", path.join(dir, "k.pub"), "--old-passphrase", path.join(dir, "pw")]);
  const text = fs.readFileSync(path.join(dir, "k.ppk"), "utf8");
  await assert.rejects(keychain.importKey({ privateKey: text }), /frase de paso/);
  const keys = await keychain.importKey({ name: "PuTTY", privateKey: text, passphrase: "clave ppk" });
  server.authorize(fs.readFileSync(path.join(dir, "k.pub"), "utf8"));
  (await connect(target({ auth: "key", keyId: keys.at(-1).id }), ctx)).end();
});

test("resource monitor reads CPU, memory, disk and network", { skip }, async () => {
  const events = [];
  const m = new SshManager(ctx, (ch, v) => events.push([ch, v]));
  const { id } = await m.openShell(target({ auth: "password", secret: server.password }));
  for (let i = 0; i < 50 && !events.some(([, v]) => v.id === id && v.stage === "open"); i++) await new Promise((r) => setTimeout(r, 100));
  const first = await m.stats(id);
  assert.equal(first.cpu, null, "first sample has no delta yet");
  await new Promise((r) => setTimeout(r, 1200));
  const s = await m.stats(id);
  m.closeShell(id);
  assert.ok(s.cpu >= 0 && s.cpu <= 100, JSON.stringify(s));
  assert.ok(s.memTotal > 0 && s.memUsed > 0 && s.memUsed <= s.memTotal);
  assert.ok(s.diskTotal > 0);
  assert.ok(s.rxRate >= 0 && s.uptime > 0 && s.cpus >= 1);
  assert.equal(s.user, server.user);
});

test("installs a keychain key on the server and it logs in", { skip }, async () => {
  const [k] = (await keychain.generate({ name: "Para instalar", type: "ed25519" })).filter((x) => x.name === "Para instalar");
  const before = fs.readFileSync(`${server.home}/.ssh/authorized_keys`, "utf8");
  fs.writeFileSync(`${server.home}/.ssh/authorized_keys`, before.trimEnd() + (before.trim() ? "\nssh-ed25519 AAAAotra sin-salto" : "ssh-ed25519 AAAAotra sin-salto"));
  const { installKey } = require("../electron/ssh.cjs");
  const r = await installKey(target({ auth: "password", secret: server.password }), k.id, ctx);
  assert.deepEqual([r.already, r.verified], [false, true], r.verifyError);
  const lines = fs.readFileSync(`${server.home}/.ssh/authorized_keys`, "utf8").split("\n");
  assert.ok(lines.includes("ssh-ed25519 AAAAotra sin-salto"), "existing last line kept intact");
  assert.equal(lines.filter((l) => l.startsWith(k.publicKey.split(" ").slice(0, 2).join(" "))).length, 1);
  const again = await installKey(target({ auth: "password", secret: server.password }), k.id, ctx);
  assert.equal(again.already, true);
  const mode = fs.statSync(`${server.home}/.ssh/authorized_keys`).mode & 0o777;
  assert.equal(mode, 0o600);
});
