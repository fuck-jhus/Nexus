const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Store } = require("../electron/store.cjs");

const vault = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from("enc:" + s),
  decryptString: (b) => b.toString().slice(4),
};
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), "nexo-store-"));

test("reads 1.x profiles and keeps their passwords", async () => {
  const d = dir();
  fs.writeFileSync(
    path.join(d, "profiles.json"),
    JSON.stringify({
      version: 1,
      profiles: [
        { id: "11111111-1111-4111-8111-111111111111", name: "VPS", host: "1.2.3.4", port: 63000, group: "", note: "", layout: "es", inputMode: "adapt", favorite: true, secret: Buffer.from("enc:pw").toString("base64") },
        { name: "roto", host: "no válido", port: 1 },
      ],
    }),
  );
  const s = new Store(d, vault);
  await s.init();
  assert.equal(s.list().length, 1);
  assert.equal(s.list()[0].hasPassword, true);
  assert.equal(s.password("11111111-1111-4111-8111-111111111111"), "pw");
});

test("saves hosts, never writes plain passwords, and removes them", async () => {
  const d = dir();
  const s = new Store(d, vault);
  await s.init();
  const { host } = await s.saveHost({ host: "vnc.example.com", port: 5900, password: "topsecret" });
  assert.equal(host.name, "vnc.example.com");
  assert.ok(!fs.readFileSync(path.join(d, "profiles.json"), "utf8").includes("topsecret"));
  await s.saveHost({ ...host, name: "Otro" });
  assert.equal(s.password(host.id), "topsecret");
  await s.saveHost({ ...host, password: null });
  assert.equal(s.password(host.id), "");
  assert.deepEqual(await s.removeHost(host.id), []);
});

test("rejects bad addresses and sanitises settings", async () => {
  const s = new Store(dir(), vault);
  await s.init();
  await assert.rejects(s.saveHost({ host: "http://x", port: 5900 }), /sin puerto ni protocolo/);
  await assert.rejects(s.saveHost({ host: "x", port: 70000 }), /puerto/);
  const settings = await s.saveSettings({ scale: "zoom", pasteDelay: 40, background: "#000000" });
  assert.equal(settings.scale, "fit");
  assert.equal(settings.pasteDelay, 40);
  assert.equal(settings.background, "#000000");
  assert.equal(settings.motion, true);
  assert.equal((await s.saveSettings({ motion: false })).motion, false);
  assert.equal((await s.saveSettings({ motion: "no" })).motion, true);
});
