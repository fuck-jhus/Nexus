// Starts a real OpenSSH server on a high port for tests (Linux, run as root).
const { spawn, execFileSync, execSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");

const USER = "nexotest";
const PASSWORD = "Prueba-123";

function available() {
  try {
    execFileSync("which", ["sshd"], { stdio: "ignore" });
    return process.getuid?.() === 0;
  } catch {
    return false;
  }
}

function ensureUser() {
  try {
    execFileSync("id", [USER], { stdio: "ignore" });
  } catch {
    execFileSync("useradd", ["-m", "-s", "/bin/bash", USER]);
  }
  execSync(`echo '${USER}:${PASSWORD}' | chpasswd`);
}

async function startSsh({ port = 2299 } = {}) {
  ensureUser();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nexo-sshd-"));
  fs.chmodSync(dir, 0o755);
  const hostKey = path.join(dir, "host_ed25519");
  execFileSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", hostKey]);
  const home = `/home/${USER}`;
  fs.mkdirSync(`${home}/.ssh`, { recursive: true });
  fs.writeFileSync(`${home}/.ssh/authorized_keys`, "");
  execSync(`chown -R ${USER}:${USER} ${home}/.ssh && chmod 700 ${home}/.ssh && chmod 600 ${home}/.ssh/authorized_keys`);
  fs.mkdirSync("/run/sshd", { recursive: true });
  const config = path.join(dir, "sshd_config");
  fs.writeFileSync(
    config,
    [
      `Port ${port}`,
      "ListenAddress 127.0.0.1",
      `HostKey ${hostKey}`,
      "PasswordAuthentication yes",
      "KbdInteractiveAuthentication no",
      "PubkeyAuthentication yes",
      "UsePAM yes",
      "AllowTcpForwarding yes",
      "Subsystem sftp internal-sftp",
      `PidFile ${dir}/sshd.pid`,
    ].join("\n") + "\n",
  );
  const proc = spawn("/usr/sbin/sshd", ["-D", "-e", "-f", config], { stdio: "ignore" });
  await new Promise((resolve, reject) => {
    const end = Date.now() + 8000;
    const tryIt = () => {
      const s = net.connect(port, "127.0.0.1");
      s.once("connect", () => (s.destroy(), resolve()));
      s.once("error", () => (Date.now() > end ? reject(new Error("sshd no arrancó")) : setTimeout(tryIt, 150)));
    };
    tryIt();
  });
  return {
    port,
    user: USER,
    password: PASSWORD,
    home,
    hostFingerprint: execFileSync("ssh-keygen", ["-l", "-E", "sha256", "-f", hostKey + ".pub"]).toString().split(" ")[1],
    authorize(publicKey) {
      fs.appendFileSync(`${home}/.ssh/authorized_keys`, publicKey.trim() + "\n");
    },
    stop() {
      proc.kill("SIGKILL");
    },
  };
}

module.exports = { available, startSsh };
