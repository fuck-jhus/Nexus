// "Liberar espacio": empties the server's trash and, when we are root (or have
// passwordless sudo), the package cache and old system logs. Linux only.

// Trash folders: our own, or every user's when we are root.
const PRELUDE = [
  'u=$(id -u 2>/dev/null) || exit 0; S=""',
  '[ "$u" = 0 ] || { sudo -n true 2>/dev/null && S="sudo -n"; }',
  'if [ "$u" = 0 ]; then dirs=$(ls -d /root/.local/share/Trash /home/*/.local/share/Trash 2>/dev/null); else dirs="$HOME/.local/share/Trash"; fi',
].join("; ");

const SCAN = [
  PRELUDE,
  'echo "@linux"; echo "@root $u ${S:+sudo}"',
  't=0; n=0; for d in $dirs; do [ -d "$d" ] || continue; s=$(du -sk "$d" 2>/dev/null | cut -f1); t=$((t+${s:-0})); c=$(find "$d/files" -mindepth 1 -maxdepth 1 2>/dev/null | wc -l); n=$((n+c)); done; echo "@trash $t $n"',
  'p=0; for c in /var/cache/apt/archives /var/cache/dnf /var/cache/yum; do [ -d "$c" ] && p=$((p+$(du -sk "$c" 2>/dev/null | cut -f1))); done; echo "@pkg $p"',
  'echo "@journal $(journalctl --disk-usage 2>/dev/null | grep -oE "[0-9.]+[KMGT]" | head -1)"',
].join("; ");

const CLEAN = {
  trash: 'for d in $dirs; do [ -d "$d" ] && find "$d/files" "$d/info" "$d/expunged" -mindepth 1 -delete 2>/dev/null; done; true',
  pkg: 'if command -v apt-get >/dev/null; then $S apt-get clean; elif command -v dnf >/dev/null; then $S dnf clean all -q; elif command -v yum >/dev/null; then $S yum clean all -q; fi',
  journal: "$S journalctl --vacuum-time=7d -q 2>/dev/null || $S journalctl --vacuum-time=7d",
};

function cleanCommand(items) {
  const parts = items.filter((k) => CLEAN[k]).map((k) => `( ${CLEAN[k]} ) >/dev/null 2>&1`);
  return parts.length ? `${PRELUDE}; ${parts.join("; ")}; echo "@done"` : "";
}

const UNIT = { K: 1024, M: 1024 ** 2, G: 1024 ** 3, T: 1024 ** 4 };

function parseScan(out) {
  const line = (k) => {
    const m = String(out).match(new RegExp(`^@${k}(?: (.*))?$`, "m"));
    return m ? (m[1] || "").trim() : null;
  };
  if (line("linux") === null) return { supported: false };
  const [uid, sudo] = (line("root") || "").split(/\s+/);
  const admin = uid === "0" || sudo === "sudo";
  const [trashKb, trashCount] = (line("trash") || "0 0").split(/\s+/).map(Number);
  const pkg = Number(line("pkg")) * 1024 || 0;
  const j = (line("journal") || "").match(/^([\d.]+)([KMGT])$/);
  return {
    supported: true,
    admin,
    trash: { bytes: (trashKb || 0) * 1024, count: trashCount || 0 },
    pkg: { bytes: pkg, allowed: admin },
    journal: { bytes: j ? Math.round(Number(j[1]) * UNIT[j[2]]) : 0, allowed: admin },
  };
}

module.exports = { SCAN, cleanCommand, parseScan };
