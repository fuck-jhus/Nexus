// Which system a server runs, from `uname -s` + /etc/os-release (or `ver` on Windows).
const OS_IDS = ["ubuntu", "debian", "centos", "rocky", "alma", "fedora", "redhat", "arch", "manjaro", "mint", "kali", "alpine", "opensuse", "nixos", "gentoo", "raspberrypi", "proxmox", "freebsd", "linux", "macos", "windows"];

const BY_ID = {
  ubuntu: "ubuntu", debian: "debian", centos: "centos", rocky: "rocky", almalinux: "alma", fedora: "fedora",
  rhel: "redhat", arch: "arch", archarm: "arch", manjaro: "manjaro", linuxmint: "mint", kali: "kali",
  alpine: "alpine", sles: "opensuse", nixos: "nixos", gentoo: "gentoo", raspbian: "raspberrypi",
};

function detectOs(out) {
  const s = String(out || "");
  if (/microsoft windows|^windows_nt|^(mingw|msys|cygwin)/im.test(s)) return "windows";
  if (/pve-manager|proxmox/i.test(s)) return "proxmox";
  const field = (k) => (s.match(new RegExp(`^${k}="?([^"\\n]+)"?`, "m")) || [])[1]?.trim().toLowerCase() || "";
  const id = field("ID");
  if (BY_ID[id]) return BY_ID[id];
  if (id.startsWith("opensuse")) return "opensuse";
  const like = field("ID_LIKE");
  if (/ubuntu/.test(like)) return "ubuntu";
  if (/debian/.test(like)) return "debian";
  if (/rhel|fedora|centos/.test(like)) return "redhat";
  if (/arch/.test(like)) return "arch";
  if (/suse/.test(like)) return "opensuse";
  if (/^freebsd/im.test(s)) return "freebsd";
  if (/^darwin/im.test(s)) return "macos";
  if (/^linux/im.test(s) || id) return "linux";
  return "";
}

module.exports = { OS_IDS, detectOs, OS_CMD: "uname -s 2>/dev/null; cat /etc/os-release 2>/dev/null; ls /etc/pve 2>/dev/null | head -1 | grep -q . && echo proxmox" };
