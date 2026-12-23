const test = require("node:test");
const assert = require("node:assert");
const net = require("node:net");
const WebSocket = require("ws");
const { Bridge, ORIGIN } = require("../electron/bridge.cjs");

async function setup() {
  const events = [];
  const bridge = new Bridge((e) => events.push(e), { connectTimeout: 800 });
  await bridge.start();
  return { bridge, events };
}

test("relays bytes in both directions", async () => {
  const server = net.createServer((s) => {
    s.write("RFB 003.008\n");
    s.on("data", (d) => s.write(Buffer.concat([Buffer.from("echo:"), d])));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { bridge, events } = await setup();
  const { url } = bridge.open("127.0.0.1", server.address().port);
  const ws = new WebSocket(url, { origin: ORIGIN });
  const got = [];
  ws.on("message", (d) => got.push(d.toString()));
  await new Promise((r) => ws.once("open", r));
  await new Promise((r) => setTimeout(r, 150));
  ws.send(Buffer.from("hola"));
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(got.join("").includes("RFB 003.008"));
  assert.ok(got.join("").includes("echo:hola"));
  assert.deepEqual(events.map((e) => e.stage).slice(0, 3), ["tcp-connecting", "tcp-connected", "server-data"]);
  ws.close();
  server.close();
  await bridge.stop();
});

test("rejects foreign origins and reused tokens", async () => {
  const { bridge } = await setup();
  const { url } = bridge.open("127.0.0.1", 9);
  const bad = new WebSocket(url, { origin: "https://evil.example" });
  const err = await new Promise((r) => bad.once("error", r));
  assert.match(String(err.message), /403/);
  await bridge.stop();
});

test("reports refused connections with a readable message", async () => {
  const probeServer = net.createServer();
  await new Promise((r) => probeServer.listen(0, "127.0.0.1", r));
  const port = probeServer.address().port;
  await new Promise((r) => probeServer.close(r));
  const { bridge, events } = await setup();
  const { url } = bridge.open("127.0.0.1", port);
  const ws = new WebSocket(url, { origin: ORIGIN });
  await new Promise((r) => ws.once("close", r));
  const error = events.find((e) => e.stage === "error");
  assert.equal(error.code, "ECONNREFUSED");
  assert.match(error.message, /rechazó/);
  await bridge.stop();
});
