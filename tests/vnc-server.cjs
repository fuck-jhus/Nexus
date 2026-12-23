// Starts a real x11vnc server on a virtual display for tests. Linux only.
const { spawn, execFileSync } = require("node:child_process");
const net = require("node:net");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function available() {
  try {
    execFileSync("which", ["Xvfb", "x11vnc"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function waitPort(port, ms = 10000) {
  const end = Date.now() + ms;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const s = net.connect(port, "127.0.0.1");
      s.once("connect", () => (s.destroy(), resolve()));
      s.once("error", () => (Date.now() > end ? reject(new Error("x11vnc no arrancó")) : setTimeout(attempt, 150)));
    };
    attempt();
  });
}

async function startServer({ display = 91, port = 5991, password = null, geometry = "1024x640x24" } = {}) {
  const procs = [];
  const xvfb = spawn("Xvfb", [`:${display}`, "-screen", "0", geometry, "-nolisten", "tcp"], { stdio: "ignore" });
  procs.push(xvfb);
  await new Promise((r) => setTimeout(r, 500));
  // A terminal gives the tests a real text console to type into.
  const log = path.join(os.tmpdir(), `nexo-typed-${display}.txt`);
  fs.writeFileSync(log, "");
  const term = spawn("xterm", ["-geometry", "100x30+0+0", "-e", `sh -c 'stty -echo; cat > ${log}'`], {
    env: { ...process.env, DISPLAY: `:${display}` },
    stdio: "ignore",
  });
  procs.push(term);
  const args = ["-display", `:${display}`, "-rfbport", String(port), "-forever", "-shared", "-quiet", "-noxdamage"];
  if (password) {
    const file = path.join(os.tmpdir(), `nexo-pass-${display}`);
    execFileSync("x11vnc", ["-storepasswd", password, file], { stdio: "ignore" });
    args.push("-rfbauth", file);
  } else args.push("-nopw");
  procs.push(spawn("x11vnc", args, { stdio: "ignore" }));
  await waitPort(port);
  await new Promise((r) => setTimeout(r, 800));
  return {
    port,
    display,
    typed: () => fs.readFileSync(log, "utf8"),
    stop() {
      for (const p of procs.reverse()) p.kill("SIGKILL");
    },
  };
}

module.exports = { available, startServer };
