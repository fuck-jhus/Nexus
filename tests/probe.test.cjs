const test = require("node:test");
const assert = require("node:assert");
const net = require("node:net");
const { probe } = require("../electron/probe.cjs");
const { available, startServer } = require("./vnc-server.cjs");

function fakeServer(onConnection) {
  return new Promise((resolve) => {
    const server = net.createServer(onConnection);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

test("closed port is reported as refused", async () => {
  const server = await fakeServer(() => {});
  const port = server.address().port;
  await new Promise((r) => server.close(r));
  const r = await probe("127.0.0.1", port);
  assert.equal(r.ok, false);
  assert.equal(r.stage, "tcp");
  assert.equal(r.code, "ECONNREFUSED");
});

test("an SSH port is recognised", async () => {
  const server = await fakeServer((s) => s.write("SSH-2.0-OpenSSH_9.6\r\n"));
  const r = await probe("127.0.0.1", server.address().port);
  server.close();
  assert.equal(r.ok, false);
  assert.match(r.message, /SSH/);
});

test("a silent port times out at the version stage", async () => {
  const sockets = [];
  const server = await fakeServer((s) => sockets.push(s));
  const r = await probe("127.0.0.1", server.address().port, { timeout: 500 });
  sockets.forEach((s) => s.destroy());
  server.close();
  assert.equal(r.stage, "version");
  assert.match(r.message, /no responde como un servidor VNC/);
});

test("a server that hangs up early is explained", async () => {
  const server = await fakeServer((s) => s.end());
  const r = await probe("127.0.0.1", server.address().port);
  server.close();
  assert.equal(r.stage, "version");
  assert.match(r.message, /cerró la conexión/);
});

test("security rejection reason is shown", async () => {
  const server = await fakeServer((s) => {
    s.write("RFB 003.008\n");
    s.once("data", () => {
      const reason = Buffer.from("Too many connections");
      const b = Buffer.alloc(5);
      b.writeUInt32BE(reason.length, 1);
      s.write(Buffer.concat([b, reason]));
    });
  });
  const r = await probe("127.0.0.1", server.address().port);
  server.close();
  assert.match(r.message, /Too many connections/);
});

test("RFB 3.3 servers are understood", async () => {
  const server = await fakeServer((s) => {
    s.write("RFB 003.003\n");
    s.once("data", () => {
      const b = Buffer.alloc(4);
      b.writeUInt32BE(2);
      s.write(b);
    });
  });
  const r = await probe("127.0.0.1", server.address().port);
  server.close();
  assert.equal(r.ok, true);
  assert.equal(r.needsPassword, true);
});

test("real x11vnc with password", { skip: !available() }, async () => {
  const vnc = await startServer({ display: 93, port: 5993, password: "secreto" });
  try {
    const r = await probe("127.0.0.1", vnc.port);
    assert.equal(r.ok, true, r.message);
    assert.equal(r.needsPassword, true);
    assert.ok(r.security.some((s) => s.type === 2));
  } finally {
    vnc.stop();
  }
});
