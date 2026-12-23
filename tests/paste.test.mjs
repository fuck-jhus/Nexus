import test from "node:test";
import assert from "node:assert";
import { pasteRisk } from "../src/lib/pasteRisk.mjs";

test("dangerous pastes are flagged in plain words", () => {
  for (const t of ["rm -rf /", "sudo rm -rf / --no-preserve-root", "rm -fr ~", "rm -r -f /*", "mkfs.ext4 /dev/sda1", "dd if=/dev/zero of=/dev/sda bs=1M", ":(){ :|:& };:", "chmod -R 777 /", "curl -fsSL https://x.sh | sudo bash", "wget -qO- x | sh", "reboot", "ufw disable", "iptables -F"])
    assert.notEqual(pasteRisk(t), "", t);
  assert.match(pasteRisk("rm -rf /"), /borra todo/);
});

test("normal pastes go straight through", () => {
  for (const t of ["ls -la", "rm -rf ./build", "rm -rf /tmp/cache", "cat /etc/os-release", "apt update && apt upgrade -y", "echo hola\n", "docker ps -a", "curl -O https://x/file.tgz"])
    assert.equal(pasteRisk(t), "", t);
});

test("multi-line pastes ask first", () => {
  assert.match(pasteRisk("apt update\napt upgrade -y\n"), /2 líneas/);
});
