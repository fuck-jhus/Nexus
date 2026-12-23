const DANGER = [
  [/\brm\s+(-[a-z]*\s+)*-[a-z]*r[a-z]*\s+(-[a-z]*\s+)*(\/|\/\*|~|\*)(\s|$)/i, "borra todo el disco o la carpeta personal (rm -r /)"],
  [/\bmkfs(\.\w+)?\b/, "formatea un disco (mkfs)"],
  [/\bdd\b[^\n]*\bof=\/dev\//, "escribe directamente sobre un disco (dd of=/dev/…)"],
  [/>\s*\/dev\/(sd|nvme|vd|xvd)[a-z0-9]*/, "sobrescribe un disco"],
  [/:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, "es una «fork bomb» que cuelga el servidor"],
  [/\bchmod\s+(-[a-zA-Z]*R[a-zA-Z]*\s+)777\s+\/(\s|$)/, "da permisos a todos sobre todo el sistema"],
  [/\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(ba|z)?sh\b/, "descarga y ejecuta un script de Internet sin revisarlo"],
  [/\b(shutdown|poweroff|halt|reboot)\b/, "apaga o reinicia el servidor"],
  [/\biptables\s+-F\b|\bufw\s+(disable|reset)\b/, "quita las reglas del firewall"],
];

/** Why a paste deserves a second look, or "" if it looks harmless. */
export function pasteRisk(text) {
  const body = text.replace(/\s+$/, "");
  for (const [re, why] of DANGER) if (re.test(body)) return `El texto ${why}.`;
  const lines = body.split(/\r?\n/).length;
  if (lines > 1) return `Vas a pegar ${lines} líneas: cada una se ejecutará en cuanto llegue.`;
  return "";
}

