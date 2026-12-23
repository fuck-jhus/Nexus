import { SCHEMES } from "./termSchemes";
export interface Theme {
  name: string;
  scheme: "light" | "dark";
  bg: string;
  panel: string;
  raised: string;
  border: string;
  text: string;
  muted: string;
  console: string;
  /** Title bar and sidebar. */
  side: string;
  /** Page background behind cards. */
  canvas: string;
  /** Accent used while the user keeps the default blue. */
  accent?: string;
  /** Terminal colours used when the terminal follows the theme. */
  term?: string;
}

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** Mixes two #rrggbb colours: t = 0 gives a, 1 gives b. */
function mix(a: string, b: string, t: number) {
  const [x, y] = [hex(a), hex(b)];
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
/** Builds a whole app theme from a few colours of a known palette. */
function make(name: string, scheme: "light" | "dark", bg: string, text: string, accent: string, term: string): Theme {
  const dark = scheme === "dark";
  return {
    name,
    scheme,
    bg,
    panel: mix(bg, text, dark ? 0.045 : 0.035),
    raised: dark ? mix(bg, text, 0.075) : mix(bg, "#ffffff", 0.7),
    border: mix(bg, text, dark ? 0.14 : 0.12),
    text,
    muted: mix(text, bg, 0.42),
    console: dark ? mix(bg, "#000000", 0.35) : "#000000",
    side: mix(bg, dark ? "#000000" : text, dark ? 0.12 : 0.03),
    canvas: mix(bg, dark ? "#000000" : text, dark ? 0.22 : 0.05),
    accent,
    term,
  };
}

export const THEMES: Record<string, Theme> = {
  light: { name: "Claro", scheme: "light", bg: "#ffffff", panel: "#f5f5f7", raised: "#ffffff", border: "#e3e3e8", text: "#1d1d1f", muted: "#86868b", console: "#000000", side: "#f7f7f9", canvas: "#f2f2f6" },
  dark: { name: "Oscuro", scheme: "dark", bg: "#1c1c1e", panel: "#252527", raised: "#2a2a2d", border: "#363639", text: "#f5f5f7", muted: "#98989d", console: "#000000", side: "#202022", canvas: "#161618" },
  midnight: { name: "Medianoche", scheme: "dark", bg: "#141824", panel: "#1a1f2d", raised: "#1f2535", border: "#2a3145", text: "#e7eaf3", muted: "#8b93a7", console: "#0b0d14", side: "#1b2030", canvas: "#10131c" },
  graphite: { name: "Grafito", scheme: "dark", bg: "#161618", panel: "#1c1c1e", raised: "#232326", border: "#2e2e31", text: "#ececf0", muted: "#8e8e93", console: "#0b0b0c", side: "#19191b", canvas: "#111113" },
  dracula: make("Drácula", "dark", "#282a36", "#f8f8f2", "#bd93f9", "dracula"),
  nord: make("Nord", "dark", "#2e3440", "#eceff4", "#88c0d0", "nord"),
  "tokyo-night": make("Tokyo Night", "dark", "#1a1b26", "#c0caf5", "#7aa2f7", "tokyo-night"),
  catppuccin: make("Catppuccin Mocha", "dark", "#1e1e2e", "#cdd6f4", "#cba6f7", "catppuccin"),
  "rose-pine": make("Rosé Pine", "dark", "#191724", "#e0def4", "#ebbcba", "rose-pine"),
  kanagawa: make("Kanagawa", "dark", "#1f1f28", "#dcd7ba", "#7e9cd8", "kanagawa-wave"),
  "gruvbox-dark": make("Gruvbox", "dark", "#282828", "#ebdbb2", "#fe8019", "gruvbox-dark"),
  everforest: make("Everforest", "dark", "#2d353b", "#d3c6aa", "#a7c080", "everforest-dark"),
  "one-dark": make("One Dark", "dark", "#282c34", "#abb2bf", "#61afef", "one-dark"),
  "github-dark": make("GitHub oscuro", "dark", "#0d1117", "#e6edf3", "#2f81f7", "github-dark"),
  "night-owl": make("Night Owl", "dark", "#011627", "#d6deeb", "#82aaff", "night-owl"),
  "solarized-dark": make("Solarizado oscuro", "dark", "#002b36", "#93a1a1", "#268bd2", "solarized-dark"),
  monokai: make("Monokai", "dark", "#272822", "#f8f8f2", "#a6e22e", "monokai"),
  "ayu-dark": make("Ayu", "dark", "#0b0e14", "#bfbdb6", "#e6b450", "ayu-dark"),
  material: make("Material", "dark", "#263238", "#eeffff", "#80cbc4", "material-dark"),
  cobalt: make("Cobalt", "dark", "#193549", "#ffffff", "#ffc600", "cobalt2"),
  synthwave: make("Synthwave", "dark", "#262335", "#ffffff", "#ff7edb", "synthwave"),
  hacker: make("Hacker", "dark", "#0a0f0a", "#b3ffc6", "#33ff66", "hacker-green"),
  "catppuccin-latte": make("Catppuccin Latte", "light", "#eff1f5", "#4c4f69", "#8839ef", "catppuccin-latte"),
  "rose-pine-dawn": make("Rosé Pine Dawn", "light", "#faf4ed", "#575279", "#d7827e", "rose-pine-dawn"),
  "github-light": make("GitHub claro", "light", "#ffffff", "#1f2328", "#0969da", "github-light"),
  "solarized-light": make("Solarizado claro", "light", "#fdf6e3", "#586e75", "#268bd2", "solarized-light"),
  "gruvbox-light": make("Gruvbox claro", "light", "#fbf1c7", "#3c3836", "#d65d0e", "gruvbox-light"),
  "nord-light": make("Nord claro", "light", "#eceff4", "#2e3440", "#5e81ac", "nord-light"),
  "everforest-light": make("Everforest claro", "light", "#fdf6e3", "#5c6a72", "#8da101", "everforest-light"),
  flexoki: make("Flexoki", "light", "#fffcf0", "#100f0f", "#205ea6", "flexoki-light"),
  "jx-desk": { name: "JX Desk", scheme: "light", bg: "#f7f8f9", panel: "#ffffff", raised: "#ffffff", border: "#dde2df", text: "#0b0c0e", muted: "#5c6460", console: "#0b0c0e", side: "#ffffff", canvas: "#f4f5f7", accent: "#0b0c0e" },
  "jx-desk-dark": { name: "JX Desk oscuro", scheme: "dark", bg: "#101216", panel: "#0d0f12", raised: "#191d24", border: "#343943", text: "#f4f5f7", muted: "#b4bac5", console: "#0b0c0e", side: "#0d0f12", canvas: "#0d0f12", accent: "#f4f5f7" },
  paper: { name: "Papel", scheme: "light", bg: "#fbfaf7", panel: "#f3f1ec", raised: "#ffffff", border: "#e4e0d8", text: "#24221e", muted: "#8b857a", console: "#141310", side: "#f6f4ef", canvas: "#f1eee7" },
};

export const ACCENTS: [string, string, string][] = [
  ["#007aff", "#0a84ff", "Azul"],
  ["#8e44ec", "#a35bf5", "Violeta"],
  ["#e8457e", "#ff5c93", "Rosa"],
  ["#ff3b30", "#ff453a", "Rojo"],
  ["#ff9500", "#ff9f0a", "Naranja"],
  ["#d9a400", "#ffd60a", "Amarillo"],
  ["#28a745", "#32d74b", "Verde"],
  ["#8e8e93", "#98989d", "Gris"],
];

const media = window.matchMedia("(prefers-color-scheme: dark)");
let current = { theme: "light", accent: "#007aff" };

export function applyTheme(theme: string, accent?: string) {
  current = { theme, accent: accent ?? current.accent };
  const id = theme === "auto" ? (media.matches ? "dark" : "light") : theme;
  const t = THEMES[id] || THEMES.light;
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(t)) if (!["name", "scheme", "accent", "term"].includes(k)) root.setProperty(`--${k}`, v as string);
  const pair = ACCENTS.find(([l]) => l === current.accent) || ACCENTS[0];
  // A named theme brings its own accent unless the user picked a colour other than the default blue.
  const color = t.accent && pair === ACCENTS[0] ? t.accent : t.scheme === "dark" ? pair[1] : pair[0];
  root.setProperty("--accent", color);
  // Pastel accents (Drácula, Nord, Rosé Pine…) need dark text on top to stay readable.
  const [r, g, b] = hex(color).map((v) => v / 255);
  root.setProperty("--on-accent", 0.299 * r + 0.587 * g + 0.114 * b > 0.62 ? mix(t.scheme === "dark" ? t.bg : "#1d1d1f", "#000000", 0.2) : "#ffffff");
  // Colour tones for icons, badges and file types: taken from the theme's own terminal palette.
  const pal = (t.term && SCHEMES[t.term]?.theme) || undefined;
  const dark = t.scheme === "dark";
  const tones: Record<string, [keyof NonNullable<typeof pal>, string, string]> = {
    red: ["red", "#e5484d", "#ff6369"],
    green: ["green", "#28a745", "#32d74b"],
    yellow: ["yellow", "#d98200", "#ffb340"],
    blue: ["blue", "#007aff", "#4ba3ff"],
    purple: ["magenta", "#8a46ec", "#bf8cff"],
    cyan: ["cyan", "#1e9bb8", "#5ac8e0"],
  };
  for (const [name, [key, light, darkc]] of Object.entries(tones)) root.setProperty(`--t-${name}`, (pal?.[key] as string) || (dark ? darkc : light));
  root.setProperty("--ok", (pal?.green as string) || (dark ? "#32d74b" : "#28c840"));
  root.setProperty("--warn", (pal?.yellow as string) || "#ff9f0a");
  root.setProperty("--bad", (pal?.red as string) || (dark ? "#ff453a" : "#ff3b30"));
  document.documentElement.dataset.scheme = t.scheme;
  document.documentElement.dataset.theme = THEMES[id] ? id : "light";
  void window.nexo?.windowChrome?.({ color: t.side, symbol: t.text }).catch(() => {});
}
media.addEventListener("change", () => current.theme === "auto" && applyTheme("auto"));

/** The terminal colours that go with an app theme ("auto" and the plain themes have none). */
/** The accent a theme brings by itself (shown as the first accent dot). */
export function themeAccent(theme: string) {
  const t = THEMES[theme === "auto" ? (media.matches ? "dark" : "light") : theme] || THEMES.light;
  return t.accent || (t.scheme === "dark" ? ACCENTS[0][1] : ACCENTS[0][0]);
}

export function themeTerm(theme: string) {
  return THEMES[theme]?.term;
}
