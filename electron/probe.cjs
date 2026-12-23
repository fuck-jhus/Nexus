const net = require("node:net");

// Security types noVNC 1.7 can negotiate.
const SUPPORTED = new Set([1, 2, 6, 16, 19, 22, 30, 113, 256]);
const NAMES = {
  1: "Sin contraseña",
  2: "Contraseña VNC",
  5: "RA2",
  6: "RA2ne (RSA-AES)",
  16: "Tight",
  18: "TLS",
  19: "VeNCrypt",
  22: "XVP",
  30: "Apple ARD",
  113: "MS-Logon II",
  256: "Plain",
};
const NETWORK = {
  ECONNREFUSED:
    "El servidor rechazó la conexión: el puerto está cerrado. Revisa que VNC esté activado y que el puerto sea el correcto.",
  ETIMEDOUT:
    "El servidor no respondió. La IP o el puerto pueden estar mal, o un firewall bloquea la conexión.",
  ENOTFOUND: "No se encontró ese nombre de servidor. Revisa la dirección.",
  EAI_AGAIN: "No se pudo resolver el nombre. Revisa tu conexión a internet.",
  EHOSTUNREACH: "No hay ruta hasta el servidor. Revisa tu red o la IP.",
  ENETUNREACH: "Tu equipo no tiene salida a esa red.",
  ECONNRESET: "El servidor cortó la conexión de inmediato.",
};

function networkMessage(code) {
  return NETWORK[code] || `Error de red (${code || "desconocido"}).`;
}

/**
 * Walk the RFB handshake up to the security types and report the stage
 * where it stops. It never sends credentials.
 */
function probe(host, port, { timeout = 10000 } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = net.createConnection({ host, port });
    let buffer = Buffer.alloc(0);
    let stage = "tcp";
    let version = null;
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.destroy();
      resolve({ ms: Date.now() - started, version, ...result });
    };
    const timer = setTimeout(() => {
      if (stage === "tcp")
        finish({ ok: false, stage, code: "ETIMEDOUT", message: networkMessage("ETIMEDOUT") });
      else
        finish({
          ok: false,
          stage,
          message:
            stage === "version"
              ? "El puerto está abierto, pero no responde como un servidor VNC."
              : "El servidor VNC dejó de responder durante la negociación.",
        });
    }, timeout);
    socket.on("connect", () => {
      stage = "version";
    });
    socket.on("error", (e) =>
      finish({ ok: false, stage, code: e.code, message: networkMessage(e.code) }),
    );
    socket.on("close", () =>
      finish({
        ok: false,
        stage,
        message:
          stage === "version"
            ? "El servidor cerró la conexión sin saludar. Puede que otra sesión VNC esté abierta o que VNC esté desactivado."
            : "El servidor cerró la conexión durante la negociación.",
      }),
    );
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (stage === "version") {
        if (buffer.length < 12) return;
        const banner = buffer.subarray(0, 12).toString("latin1");
        const m = /^RFB (\d{3})\.(\d{3})\n$/.exec(banner);
        if (!m) {
          const text = buffer.toString("latin1");
          let message = "Ese puerto no es un servidor VNC.";
          if (text.startsWith("SSH-")) message = "Ese puerto es SSH, no VNC. Usa el puerto VNC del panel de tu proveedor.";
          else if (/^HTTP\//.test(text)) message = "Ese puerto es un servidor web, no VNC.";
          return finish({ ok: false, stage, message });
        }
        const major = Number(m[1]),
          minor = Number(m[2]);
        version = `${major}.${minor}`;
        buffer = buffer.subarray(12);
        const reply = major === 3 && minor < 7 ? "RFB 003.003\n" : minor >= 8 || major > 3 ? "RFB 003.008\n" : "RFB 003.007\n";
        socket.write(reply);
        stage = reply === "RFB 003.003\n" ? "security33" : "security";
      }
      if (stage === "security33") {
        if (buffer.length < 4) return;
        const type = buffer.readUInt32BE(0);
        if (type === 0) return finish({ ok: false, stage, message: "El servidor rechazó la conexión." });
        return finish(result([type]));
      }
      if (stage === "security") {
        if (buffer.length < 1) return;
        const count = buffer[0];
        if (count === 0) {
          if (buffer.length < 5) return;
          const len = buffer.readUInt32BE(1);
          if (buffer.length < 5 + len) return;
          const reason = buffer.subarray(5, 5 + len).toString("utf8");
          return finish({ ok: false, stage, message: `El servidor rechazó la conexión: ${reason}` });
        }
        if (buffer.length < 1 + count) return;
        return finish(result([...buffer.subarray(1, 1 + count)]));
      }
    });
  });
}

function result(types) {
  const security = types.map((t) => ({ type: t, name: NAMES[t] || `Tipo ${t}`, supported: SUPPORTED.has(t) }));
  if (!security.some((s) => s.supported))
    return {
      ok: false,
      stage: "security",
      security,
      message: `El servidor solo ofrece métodos de seguridad no compatibles: ${security.map((s) => s.name).join(", ")}.`,
    };
  return {
    ok: true,
    stage: "ready",
    security,
    needsPassword: !types.includes(1),
    message: "El servidor VNC responde correctamente.",
  };
}

module.exports = { probe, networkMessage };
