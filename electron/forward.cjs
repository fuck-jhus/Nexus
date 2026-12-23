const net = require("node:net");

/** Runs port-forwarding rules over SSH. connectFor(rule) -> Promise<ssh2 Client>. */
class Forwarder {
  constructor(connectFor, emit) {
    this.connectFor = connectFor;
    this.emit = emit;
    this.active = new Map();
  }
  status() {
    return [...this.active.values()].map(({ rule, state, error, connections }) => ({ id: rule.id, state, error, connections }));
  }
  report(entry, patch) {
    Object.assign(entry, patch);
    this.emit("fwd:status", { id: entry.rule.id, state: entry.state, error: entry.error, connections: entry.connections });
  }
  async start(rule) {
    if (this.active.has(rule.id)) return;
    const entry = { rule, state: "starting", error: undefined, connections: 0, sockets: new Set(), server: null, client: null, stopped: false };
    this.active.set(rule.id, entry);
    this.report(entry, {});
    try {
      entry.client = await this.connectFor(rule);
      if (entry.stopped) return entry.client.end();
      entry.client.on("close", () => !entry.stopped && this.fail(entry, "Se cerró la conexión SSH."));
      entry.client.on("error", (e) => !entry.stopped && this.fail(entry, e.message));
      if (rule.type === "remote") await this.startRemote(entry);
      else await this.listen(entry, rule.type === "dynamic" ? (s) => this.socks(entry, s) : (s) => this.local(entry, s));
      this.report(entry, { state: "running" });
    } catch (e) {
      this.fail(entry, e.message);
      throw e;
    }
  }
  stop(id) {
    const entry = this.active.get(id);
    if (!entry) return;
    entry.stopped = true;
    this.active.delete(id);
    this.close(entry);
    this.emit("fwd:status", { id, state: "stopped", connections: 0 });
  }
  stopAll() {
    for (const id of [...this.active.keys()]) this.stop(id);
  }
  fail(entry, message) {
    this.close(entry);
    this.active.delete(entry.rule.id);
    this.report(entry, { state: "error", error: message, connections: 0 });
  }
  close(entry) {
    entry.server?.close();
    for (const s of entry.sockets) s.destroy();
    entry.sockets.clear();
    if (entry.rule.type === "remote" && entry.client) entry.client.unforwardIn(entry.rule.bindHost, entry.rule.bindPort, () => {});
    entry.client?.end();
  }
  track(entry, socket) {
    entry.sockets.add(socket);
    this.report(entry, { connections: entry.sockets.size });
    socket.on("close", () => {
      entry.sockets.delete(socket);
      if (this.active.get(entry.rule.id) === entry) this.report(entry, { connections: entry.sockets.size });
    });
  }
  listen(entry, onSocket) {
    return new Promise((resolve, reject) => {
      const server = net.createServer((socket) => {
        this.track(entry, socket);
        socket.on("error", () => {});
        onSocket(socket);
      });
      server.once("error", (e) =>
        reject(new Error(e.code === "EADDRINUSE" ? `El puerto ${entry.rule.bindPort} de este PC ya está en uso.` : e.code === "EACCES" ? `No hay permiso para usar el puerto ${entry.rule.bindPort}.` : e.message)),
      );
      server.listen(entry.rule.bindPort, entry.rule.bindHost, () => {
        entry.server = server;
        resolve();
      });
    });
  }
  pipeOut(entry, socket, host, port, ready) {
    entry.client.forwardOut(socket.remoteAddress || "127.0.0.1", socket.remotePort || 0, host, port, (err, stream) => {
      if (err) {
        ready?.(false);
        return socket.destroy();
      }
      ready?.(true);
      stream.on("error", () => socket.destroy());
      socket.on("close", () => stream.close?.());
      socket.pipe(stream).pipe(socket);
    });
  }
  local(entry, socket) {
    this.pipeOut(entry, socket, entry.rule.destHost, entry.rule.destPort);
  }
  startRemote(entry) {
    const { bindHost, bindPort, destHost, destPort } = entry.rule;
    return new Promise((resolve, reject) => {
      entry.client.on("tcp connection", (info, accept, rejectConn) => {
        if (info.destPort !== bindPort) return rejectConn();
        const stream = accept();
        const socket = net.connect(destPort, destHost);
        this.track(entry, socket);
        socket.on("error", () => stream.close());
        stream.on("error", () => socket.destroy());
        stream.pipe(socket).pipe(stream);
      });
      entry.client.forwardIn(bindHost, bindPort, (err) =>
        err ? reject(new Error(`El servidor no permitió escuchar en ${bindHost}:${bindPort} (revisa AllowTcpForwarding o GatewayPorts).`)) : resolve(),
      );
    });
  }
  // Minimal SOCKS5 (no auth, CONNECT) so browsers can exit through the server.
  socks(entry, socket) {
    let buf = Buffer.alloc(0);
    let phase = "greeting";
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (phase === "greeting") {
        if (buf.length < 2) return;
        if (buf[0] !== 5) return socket.destroy();
        const n = buf[1];
        if (buf.length < 2 + n) return;
        const methods = buf.subarray(2, 2 + n);
        buf = buf.subarray(2 + n);
        if (!methods.includes(0)) return socket.end(Buffer.from([5, 0xff]));
        socket.write(Buffer.from([5, 0]));
        phase = "request";
      }
      if (phase === "request") {
        if (buf.length < 5) return;
        if (buf[0] !== 5 || buf[1] !== 1) return socket.end(Buffer.from([5, 7, 0, 1, 0, 0, 0, 0, 0, 0]));
        let host, offset;
        if (buf[3] === 1) {
          if (buf.length < 10) return;
          host = [...buf.subarray(4, 8)].join(".");
          offset = 8;
        } else if (buf[3] === 3) {
          const len = buf[4];
          if (buf.length < 5 + len + 2) return;
          host = buf.subarray(5, 5 + len).toString();
          offset = 5 + len;
        } else if (buf[3] === 4) {
          if (buf.length < 22) return;
          host = buf.subarray(4, 20).toString("hex").match(/.{4}/g).join(":");
          offset = 20;
        } else return socket.end(Buffer.from([5, 8, 0, 1, 0, 0, 0, 0, 0, 0]));
        const port = buf.readUInt16BE(offset);
        const rest = buf.subarray(offset + 2);
        phase = "connecting";
        socket.removeListener("data", onData);
        socket.pause();
        this.pipeOut(entry, socket, host, port, (ok) => {
          socket.write(Buffer.from([5, ok ? 0 : 5, 0, 1, 0, 0, 0, 0, 0, 0]));
          if (ok && rest.length) socket.unshift(rest);
          socket.resume();
        });
      }
    };
    socket.on("data", onData);
  }
}

module.exports = { Forwarder };
