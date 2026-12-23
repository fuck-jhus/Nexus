const test = require("node:test");
const assert = require("node:assert");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { SCAN, cleanCommand, parseScan } = require("../electron/cleanup.cjs");

test("parses the scan of a Linux server", () => {
  const r = parseScan("@linux\n@root 1000 sudo\n@trash 2048 3\n@pkg 512\n@journal 120.5M\n");
  assert.equal(r.supported, true);
  assert.equal(r.admin, true);
  assert.deepEqual(r.trash, { bytes: 2048 * 1024, count: 3 });
  assert.equal(r.pkg.bytes, 512 * 1024);
  assert.equal(r.journal.bytes, Math.round(120.5 * 1024 ** 2));
  assert.equal(parseScan("@linux\n@root 1000\n@trash 0 0\n@pkg 0\n@journal\n").pkg.allowed, false);
  assert.equal(parseScan("'id' is not recognized").supported, false);
});

test("empties the trash for real and nothing else", { skip: process.platform === "win32" }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "nexo-trash-"));
  const trash = path.join(home, ".local/share/Trash");
  fs.mkdirSync(path.join(trash, "files/carpeta"), { recursive: true });
  fs.mkdirSync(path.join(trash, "info"), { recursive: true });
  fs.writeFileSync(path.join(trash, "files/viejo.bin"), Buffer.alloc(300000));
  fs.writeFileSync(path.join(trash, "files/carpeta/a.txt"), "a");
  fs.writeFileSync(path.join(trash, "info/viejo.bin.trashinfo"), "[Trash Info]");
  fs.writeFileSync(path.join(home, "importante.txt"), "no tocar");
  const run = (cmd) => execFileSync("sh", ["-c", cmd], { env: { PATH: process.env.PATH, HOME: home }, encoding: "utf8" });
  if (process.getuid?.() === 0) return; // as root the scan looks at /root and /home instead
  const before = parseScan(run(SCAN));
  assert.equal(before.trash.count, 2);
  assert.ok(before.trash.bytes >= 300000);
  run(cleanCommand(["trash"]));
  assert.deepEqual(fs.readdirSync(path.join(trash, "files")), []);
  assert.deepEqual(fs.readdirSync(path.join(trash, "info")), []);
  assert.equal(fs.readFileSync(path.join(home, "importante.txt"), "utf8"), "no tocar");
  assert.equal(parseScan(run(SCAN)).trash.count, 0);
});
