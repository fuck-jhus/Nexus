const http = require("node:http");
const net = require("node:net");
const { randomBytes, randomUUID } = require("node:crypto");
const { WebSocketServer, createWebSocketStream } = require("ws");
const { networkMessage } = require("./probe.cjs");

const ORIGIN = "app://nexo";

/**
 * Local WebSocket <-> TCP relay for noVNC. Each session gets a one-time
 * token URL on 127.0.0.1 and reports its stages through onEvent.
 */
class Bridge {
  constructor(onEvent = () => {}, { origin = ORIGIN, connectTimeout = 12000, tunnel } = {}) {
    // tunnel(spec, onStage) -> Promise<Duplex> opens a forwarded SSH channel.
    this.tunnel = tunnel;
    this.sessions = new Map();
    this.onEvent = onEvent;
    this.origin = origin;
    this.connectTimeout = connectTimeout;
  }
  async start() {
    this.http = http.createServer((_req, res) => {
      res.writeHead(404);
      res.end();
    });
    this.wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });
    this.http.on("upgrade", (req, socket, head) => {
      const session = this.sessions.get(req.url?.slice(1));
      if (!session || session.ws || req.headers.origin !== this.origin) {
        socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => this.attach(session, ws));
    });
    await new Promise((resolve, reject) => {
      this.http.once("error", reject);
      this.http.listen(0, "127.0.0.1", resolve);
    });
    this.port = this.http.address().port;
  }
  open(host, port, tunnel = null) {
    const id = randomUUID();
    const token = randomBytes(32).toString("hex");
    const session = { id, token, host, port, tunnel, bytes: 0 };
    // The renderer must claim the URL quickly; unused tokens expire.
    session.expiry = setTimeout(() => this.close(id), 30000);
    session.expiry.unref?.();
    this.sessions.set(token, session);
    return { id, url: `ws://127.0.0.1:${this.port}/${token}` };
  }
  attach(session, ws) {
    clearTimeout(session.expiry);
    session.ws = ws;
    const emit = (stage, extra = {}) => this.onEvent({ id: session.id, stage, ...extra });
    if (session.tunnel) return this.attachTunnel(session, ws, emit);
    emit("tcp-connecting");
    const tcp = net.createConnection({ host: session.host, port: session.port });
    session.tcp = tcp;
    tcp.setNoDelay(true);
    // Notice a dead link (server rebooted, Wi-Fi changed) in seconds instead of minutes.
    tcp.setKeepAlive(true, 5000);
    const fail = (code) => {
      if (session.failed) return;
      session.failed = true;
      emit("error", { code, message: networkMessage(code), bytes: session.bytes });
      this.close(session.id);
    };
    session.timer = setTimeout(() => fail("ETIMEDOUT"), this.connectTimeout);
    tcp.once("connect", () => {
      clearTimeout(session.timer);
      emit("tcp-connected");
      const stream = createWebSocketStream(ws, { encoding: null });
      session.stream = stream;
      stream.on("error", () => this.close(session.id));
      tcp.on("data", (d) => {
        if (session.bytes === 0) emit("server-data");
        session.bytes += d.length;
      });
      stream.pipe(tcp);
      tcp.pipe(stream);
    });
    tcp.on("error", (e) => fail(e.code));
    tcp.on("close", () => {
      if (!session.failed) emit("tcp-closed", { bytes: session.bytes });
      this.close(session.id);
    });
    ws.on("close", () => this.close(session.id));
    ws.on("error", () => this.close(session.id));
  }
  attachTunnel(session, ws, emit) {
    emit("ssh-connecting");
    ws.on("close", () => this.close(session.id));
    ws.on("error", () => this.close(session.id));
    // Closing the tab while the SSH login still runs (or waits for a password) stops it right away.
    session.control = {};
    this.tunnel(session.tunnel, (stage) => emit(`ssh-${stage}`), session.control)
      .then(({ client, stream }) => {
        if (!this.find(session.id)) return client.end();
        session.client = client;
        session.tcp = stream;
        emit("tcp-connected");
        const ws2 = createWebSocketStream(ws, { encoding: null });
        session.stream = ws2;
        ws2.on("error", () => this.close(session.id));
        stream.on("data", (d) => {
          if (session.bytes === 0) emit("server-data");
          session.bytes += d.length;
        });
        ws2.pipe(stream);
        stream.pipe(ws2);
        stream.on("close", () => {
          if (!session.failed) emit("tcp-closed", { bytes: session.bytes });
          this.close(session.id);
        });
      })
      .catch((e) => {
        session.failed = true;
        emit("error", { message: e.message, ssh: true });
        this.close(session.id);
      });
  }
  find(id) {
    return [...this.sessions.values()].find((s) => s.id === id);
  }
  close(id) {
    const s = this.find(id);
    if (!s) return;
    this.sessions.delete(s.token);
    clearTimeout(s.expiry);
    clearTimeout(s.timer);
    if (!s.client) s.control?.abort?.();
    s.tcp?.destroy();
    s.client?.end();
    s.stream?.destroy();
    s.ws?.terminate();
  }
  async stop() {
    for (const s of [...this.sessions.values()]) this.close(s.id);
    this.wss?.close();
    if (this.http?.listening) await new Promise((r) => this.http.close(r));
  }
}

module.exports = { Bridge, ORIGIN };
