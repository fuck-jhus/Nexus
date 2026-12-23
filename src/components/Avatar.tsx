import type { Host } from "../types";
import { OS } from "../lib/osIcons";

export const HOST_COLORS = ["#4f8cff", "#22c55e", "#f97316", "#e11d48", "#a855f7", "#14b8a6", "#eab308", "#64748b"];

type AvatarHost = Pick<Host, "color" | "name" | "host"> & Partial<Pick<Host, "os" | "detectedOs">>;

export function hostColor(h: AvatarHost) {
  const os = osOf(h);
  if (os) return OS[os].color;
  if (h.color) return h.color;
  let n = 0;
  for (const c of h.name + h.host) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return HOST_COLORS[n % HOST_COLORS.length];
}

export function osOf(h: AvatarHost) {
  const id = h.os || h.detectedOs || "";
  return id in OS ? id : "";
}

export function initials(name: string) {
  if (/^[\d.:\[\]a-f]+$/i.test(name) && /\d/.test(name)) return "IP";
  const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/);
  if (!words[0]) return "#";
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}

/** Light logo colours (Linux's yellow) need a dark glyph to stay readable. */
function ink(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.7 ? "#1d1d1f" : "#fff";
}

export function OsGlyph({ os, size = 16, color }: { os: string; size?: number; color?: string }) {
  const info = OS[os];
  if (!info) return null;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill={color ?? info.color}>
      <path d={info.path} />
    </svg>
  );
}

/** `soft` draws a tinted tile with a coloured glyph instead of a solid one. */
export function Avatar({ host, size = 32, status, soft }: { host: AvatarHost; size?: number; status?: string; soft?: boolean }) {
  const color = hostColor(host);
  const os = osOf(host);
  return (
    <span
      className={`avatar ${os ? "os" : ""} ${soft ? "soft" : ""}`}
      title={os ? OS[os].name : undefined}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        ["--c" as string]: color,
        background: soft ? undefined : `linear-gradient(180deg, color-mix(in srgb, ${color} 82%, #fff), ${color})`,
      }}
    >
      {os ? <OsGlyph os={os} size={Math.round(size * (soft ? 0.52 : 0.56))} color={soft ? (ink(color) === "#fff" ? color : `color-mix(in srgb, ${color} 72%, #000)`) : ink(color)} /> : initials(host.name)}
      {status !== undefined && <i className={`status ${status}`} />}
    </span>
  );
}
