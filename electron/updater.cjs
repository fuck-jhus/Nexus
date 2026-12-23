const { EventEmitter } = require("node:events");
const config = require("./update-config.cjs");

/** "2.10.0" > "2.9.3"; ignores a leading "v" and any "-beta" suffix. */
function newer(a, b) {
  const p = (v) => String(v).replace(/^v/, "").split("-")[0].split(".").map((n) => parseInt(n, 10) || 0);
  const [x, y] = [p(a), p(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

/** Release notes from GitHub come as Markdown or HTML; the app shows plain lines. */
function plainNotes(notes) {
  const text = Array.isArray(notes) ? notes.map((n) => n.note || "").join("\n") : String(notes || "");
  return text
    .replace(/<\/(p|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/^#+\s*/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 2000);
}

/**
 * Finds, downloads and installs new versions.
 * - Installed (Setup.exe): electron-updater downloads in the background and installs on restart.
 * - Portable: it cannot replace itself, so it only reports the new version and its download page.
 * - Running from source: does nothing.
 */
class Updater extends EventEmitter {
  constructor({ app, fetch, current = app.getVersion(), portable = !!process.env.PORTABLE_EXECUTABLE_DIR, auto = null }) {
    super();
    this.app = app;
    this.fetch = fetch;
    this.current = current;
    this.portable = portable;
    this.auto = auto;
    this.state = { status: "idle", current };
    this.timer = null;
    if (!config.owner) this.set({ status: "unconfigured" });
    else if (!app.isPackaged && !process.env.NEXO_UPDATE_TEST) this.set({ status: "dev" });
    else if (!portable) this.wire();
  }

  set(patch) {
    this.state = { ...this.state, ...patch, current: this.current, portable: this.portable };
    this.emit("state", this.state);
  }

  get enabled() {
    return !["unconfigured", "dev"].includes(this.state.status);
  }

  page(version) {
    return `https://github.com/${config.owner}/${config.repo}/releases${version ? `/tag/v${String(version).replace(/^v/, "")}` : "/latest"}`;
  }

  wire() {
    if (!this.auto) this.auto = require("electron-updater").autoUpdater;
    const u = this.auto;
    u.autoDownload = false;
    u.autoInstallOnAppQuit = true;
    u.on("checking-for-update", () => this.set({ status: "checking", error: undefined }));
    u.on("update-available", (info) => this.set({ status: "available", version: info.version, notes: plainNotes(info.releaseNotes), date: info.releaseDate, url: this.page(info.version) }));
    u.on("update-not-available", () => this.set({ status: "none", checkedAt: Date.now() }));
    u.on("download-progress", (p) => this.set({ status: "downloading", percent: p.percent, speed: p.bytesPerSecond, done: p.transferred, total: p.total }));
    u.on("update-downloaded", (info) => this.set({ status: "ready", version: info.version }));
    u.on("error", (e) => this.set({ status: "error", error: friendly(e) }));
  }

  /** Looks for a new version. `quiet` checks (on start and every few hours) never show errors. */
  async check({ quiet = false } = {}) {
    if (!this.enabled || ["checking", "downloading", "ready"].includes(this.state.status)) return this.state;
    try {
      if (this.portable) await this.checkPortable();
      else await this.auto.checkForUpdates();
    } catch (e) {
      this.set(quiet ? { status: "idle" } : { status: "error", error: friendly(e) });
    }
    return this.state;
  }

  async checkPortable() {
    this.set({ status: "checking", error: undefined });
    const r = await this.fetch(`https://api.github.com/repos/${config.owner}/${config.repo}/releases/latest`, { headers: { Accept: "application/vnd.github+json", "User-Agent": "Nexus" } });
    if (r.status === 404) return this.set({ status: "none", checkedAt: Date.now() });
    if (!r.ok) throw new Error(`GitHub respondió ${r.status}`);
    const rel = await r.json();
    const version = String(rel.tag_name || "").replace(/^v/, "");
    if (!newer(version, this.current)) return this.set({ status: "none", checkedAt: Date.now() });
    const asset = (rel.assets || []).find((a) => /portable.*\.exe$/i.test(a.name));
    this.set({ status: "available", version, notes: plainNotes(rel.body), date: rel.published_at, url: asset?.browser_download_url || rel.html_url || this.page(version) });
  }

  async download() {
    if (this.portable || this.state.status !== "available") return this.state;
    this.set({ status: "downloading", percent: 0 });
    try {
      await this.auto.downloadUpdate();
    } catch (e) {
      this.set({ status: "error", error: friendly(e) });
    }
    return this.state;
  }

  install() {
    if (this.state.status === "ready") setImmediate(() => this.auto.quitAndInstall(false, true));
  }

  /** Checks a few seconds after start and then every `hours`. */
  schedule(on, hours = 6) {
    clearInterval(this.timer);
    clearTimeout(this.first);
    if (!on || !this.enabled) return;
    this.first = setTimeout(() => void this.check({ quiet: true }), 8000);
    this.timer = setInterval(() => void this.check({ quiet: true }), hours * 3600_000);
  }
}

function friendly(e) {
  const m = String(e?.message || e);
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|net::ERR/i.test(m)) return "Sin conexión a internet o GitHub no responde.";
  if (/404|Cannot find latest|No published versions/i.test(m)) return "Todavía no hay versiones publicadas.";
  if (/sha512 checksum mismatch/i.test(m)) return "La descarga llegó dañada. Vuelve a intentarlo.";
  return m.split("\n")[0].slice(0, 200);
}

module.exports = { Updater, newer, plainNotes };
