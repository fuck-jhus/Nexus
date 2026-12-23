const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { Keychain } = require("../electron/keychain.cjs");
const { connect } = require("../electron/ssh.cjs");
const { Forwarder } = require("../electron/forward.cjs");
const { Library, validateRule, validateSnippet } = require("../electron/library.cjs");
const { available, startSsh } = require("./ssh-server.cjs");

const vault = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() };
const skip = !available();
let server, ctx, echo, echoPort;

test.before(async () => {
  if (skip) return;
  server = await startSsh({ port: 2298 });
  const keychain = new Keychain(fs.mkdtempSync(path.join(os.tmpdir(), "nexo-fw-")), vault);
  await keychain.init();
  ctx = { keychain, settings: {}, prompt: async (kind) => (kind === "hostkey" ? true : null) };
  // A plain TCP echo service, reachable from the SSH server (same machine).
  echo = net.createServer((s) => s.on("data", (d) => s.write("eco:" + d)));
  await new Promise((r) => echo.listen(0, "127.0.0.1", r));
  echoPort = echo.address().port;
});
test.after(() => {
  server?.stop();
  echo?.close();
});

const target = (extra) => ({ host: "127.0.0.1", port: server.port, username: server.user, auth: "password", secret: server.password, ...extra });
const ask = (port, payload, prelude) =>
  new Promise((resolve, reject) => {
    const s = net.connect(port, "127.0.0.1");
    let got = Buffer.alloc(0);
    s.on("connect", () => s.write(prelude ? prelude : payload));
    s.on("data", (d) => {
      got = Buffer.concat([got, d]);
      if (got.includes("eco:")) {
        s.destroy();
        resolve(got);
      }
    });
    s.on("error", reject);
    setTimeout(() => (s.destroy(), reject(new Error("sin respuesta: " + got.toString("hex")))), 5000);
  });

test("connects through a jump host", { skip }, async () => {
  const c = await connect(target({ jump: target() }), ctx);
  const out = await new Promise((resolve, reject) =>
    c.exec("echo saltado", (e, st) => {
      if (e) return reject(e);
      let t = "";
      st.on("data", (d) => (t += d)).on("close", () => resolve(t));
    }),
  );
  c.end();
  assert.match(out, /saltado/);
});

test("jump host failures say which hop failed", { skip }, async () => {
  await assert.rejects(connect(target({ jump: target({ secret: "mala" }) }), ctx), /Servidor de salto 127\.0\.0\.1/);
});

const forwarder = () => new Forwarder(() => connect(target(), ctx), () => {});

test("local forward reaches a service behind the server", { skip }, async () => {
  const f = forwarder();
  await f.start(validateRule({ hostId: crypto.randomUUID(), type: "local", bindPort: 17001, destHost: "127.0.0.1", destPort: echoPort }));
  assert.equal((await ask(17001, "hola")).toString(), "eco:hola");
  f.stopAll();
});

test("busy local port is explained", { skip }, async () => {
  const blocker = net.createServer();
  await new Promise((r) => blocker.listen(17002, "127.0.0.1", r));
  const f = forwarder();
  await assert.rejects(f.start(validateRule({ hostId: crypto.randomUUID(), type: "local", bindPort: 17002, destHost: "127.0.0.1", destPort: echoPort })), /ya está en uso/);
  blocker.close();
});

test("remote forward exposes a PC service on the server", { skip }, async () => {
  const f = forwarder();
  await f.start(validateRule({ hostId: crypto.randomUUID(), type: "remote", bindPort: 17003, destHost: "127.0.0.1", destPort: echoPort }));
  assert.equal((await ask(17003, "remoto")).toString(), "eco:remoto");
  f.stopAll();
});

test("dynamic forward is a working SOCKS5 proxy", { skip }, async () => {
  const f = forwarder();
  await f.start(validateRule({ hostId: crypto.randomUUID(), type: "dynamic", bindPort: 17004 }));
  const got = await new Promise((resolve, reject) => {
    const s = net.connect(17004, "127.0.0.1");
    let step = 0;
    let buf = Buffer.alloc(0);
    s.on("connect", () => s.write(Buffer.from([5, 1, 0])));
    s.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      if (step === 0 && buf.length >= 2) {
        assert.deepEqual([...buf.subarray(0, 2)], [5, 0]);
        buf = buf.subarray(2);
        step = 1;
        const host = Buffer.from("localhost");
        const port = Buffer.alloc(2);
        port.writeUInt16BE(echoPort);
        s.write(Buffer.concat([Buffer.from([5, 1, 0, 3, host.length]), host, port]));
      }
      if (step === 1 && buf.length >= 10) {
        assert.equal(buf[1], 0, "SOCKS reply should be success");
        buf = buf.subarray(10);
        step = 2;
        s.write("socks");
      }
      if (step === 2 && buf.includes("eco:")) {
        s.destroy();
        resolve(buf.toString());
      }
    });
    s.on("error", reject);
    setTimeout(() => reject(new Error("SOCKS sin respuesta")), 5000);
  });
  assert.equal(got, "eco:socks");
  f.stopAll();
});

test("library validates and stores snippets and rules", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nexo-lib-"));
  const lib = new Library(dir);
  await lib.init();
  const sn = await lib.upsert("snippets", { command: "apt update && apt upgrade -y\r\n" });
  assert.equal(sn.name, "apt update && apt upgrade -y");
  assert.equal(sn.command, "apt update && apt upgrade -y\n");
  assert.throws(() => validateSnippet({ command: "  " }), /comando/);
  const hostId = crypto.randomUUID();
  const r = await lib.upsert("rules", { hostId, type: "local", bindPort: 8080, destPort: 80 });
  assert.equal(r.destHost, "127.0.0.1");
  assert.equal(r.name, ":8080 → 127.0.0.1:80");
  await assert.rejects(lib.upsert("rules", { hostId, type: "dynamic", bindPort: 8080 }), /puerto 8080/);
  assert.throws(() => validateRule({ hostId, type: "local", bindPort: 0, destPort: 1 }), /entre 1 y 65535/);
  const again = new Library(dir);
  await again.init();
  assert.equal(again.snippets.length, 1);
  assert.equal(again.rules.length, 1);
});
