const test = require("node:test");
const assert = require("node:assert");
const { Updater, newer, plainNotes } = require("../electron/updater.cjs");
const config = require("../electron/update-config.cjs");
const pkg = require("../package.json");

test("versions compare as numbers", () => {
  assert.ok(newer("2.10.0", "2.9.3"));
  assert.ok(newer("v2.5.0", "2.4.1"));
  assert.ok(!newer("2.4.1", "2.4.1"));
  assert.ok(!newer("2.4.0", "2.4.1"));
  assert.ok(!newer("2.5.0-beta", "2.5.0"));
});

test("release notes become plain lines", () => {
  assert.equal(plainNotes("## Novedades\n- Panel de archivos\n- <b>Temas</b>"), "Novedades\n- Panel de archivos\n- Temas");
});

test("the in-app check and the installer point at the same repository", () => {
  const pub = [].concat(pkg.build.publish)[0];
  assert.equal(pub.provider, "github");
  assert.equal(pub.owner, config.owner);
  assert.equal(pub.repo, config.repo);
});

const app = (packaged = true) => ({ isPackaged: packaged, getVersion: () => "2.4.1" });
const reply = (status, body) => async () => ({ status, ok: status < 400, json: async () => body });

test("portable build finds a newer release and its Portable download", async () => {
  const u = new Updater({
    app: app(),
    portable: true,
    fetch: reply(200, { tag_name: "v2.5.0", body: "- Actualizaciones", html_url: "https://github.com/x/y/releases/tag/v2.5.0", assets: [{ name: "Nexus-2.5.0-Setup.exe", browser_download_url: "s" }, { name: "Nexus-2.5.0-Portable.exe", browser_download_url: "p" }] }),
  });
  const st = await u.check();
  assert.equal(st.status, "available");
  assert.equal(st.version, "2.5.0");
  assert.equal(st.url, "p");
});

test("portable build says it is up to date, or that nothing is published yet", async () => {
  assert.equal((await new Updater({ app: app(), portable: true, fetch: reply(200, { tag_name: "v2.4.1", assets: [] }) }).check()).status, "none");
  assert.equal((await new Updater({ app: app(), portable: true, fetch: reply(404, {}) }).check()).status, "none");
});

test("quiet checks never surface errors", async () => {
  const u = new Updater({ app: app(), portable: true, fetch: async () => { throw new Error("getaddrinfo ENOTFOUND api.github.com"); } });
  assert.equal((await u.check({ quiet: true })).status, "idle");
  const st = await u.check();
  assert.equal(st.status, "error");
  assert.match(st.error, /Sin conexión/);
});

test("installed build downloads through electron-updater and installs on restart", async () => {
  const { EventEmitter } = require("node:events");
  const auto = new EventEmitter();
  let installed = false;
  auto.checkForUpdates = async () => auto.emit("update-available", { version: "2.5.0", releaseNotes: "<li>Algo</li>" });
  auto.downloadUpdate = async () => {
    auto.emit("download-progress", { percent: 50, bytesPerSecond: 1000, transferred: 5, total: 10 });
    auto.emit("update-downloaded", { version: "2.5.0" });
  };
  auto.quitAndInstall = () => (installed = true);
  const u = new Updater({ app: app(), portable: false, auto });
  assert.equal((await u.check()).status, "available");
  assert.equal((await u.download()).status, "ready");
  u.install();
  await new Promise((r) => setImmediate(r));
  assert.ok(installed);
});

test("running from source does nothing", async () => {
  const u = new Updater({ app: app(false), portable: false, fetch: () => assert.fail("no network") });
  assert.equal((await u.check()).status, "dev");
});
