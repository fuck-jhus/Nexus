import { themeTerm } from "./themes";
import type { ITheme } from "@xterm/xterm";

const ansi = (c: string[]) => ({
  black: c[0], red: c[1], green: c[2], yellow: c[3], blue: c[4], magenta: c[5], cyan: c[6], white: c[7],
  brightBlack: c[8], brightRed: c[9], brightGreen: c[10], brightYellow: c[11], brightBlue: c[12], brightMagenta: c[13], brightCyan: c[14], brightWhite: c[15],
});

export const SCHEMES: Record<string, { name: string; theme: ITheme }> = {
  "nexo-light": {
    name: "Nexus claro",
    theme: { background: "#ffffff", foreground: "#1d1d1f", cursor: "#007aff", selectionBackground: "#b3d7ff", ...ansi(["#1d1d1f", "#c41a16", "#007400", "#826b28", "#0e39a5", "#a90d91", "#3e8087", "#c7c7cc", "#86868b", "#e33e2d", "#28a745", "#b58900", "#007aff", "#bf5af2", "#32a3c4", "#ffffff"]) },
  },
  "nexo-dark": {
    name: "Nexus oscuro",
    theme: { background: "#1e1e1e", foreground: "#e5e5ea", cursor: "#0a84ff", selectionBackground: "#3a4a66", ...ansi(["#1e1e1e", "#ff453a", "#32d74b", "#ffd60a", "#0a84ff", "#bf5af2", "#64d2ff", "#d1d1d6", "#636366", "#ff6961", "#5ce06f", "#ffe55c", "#409cff", "#da8fff", "#70d7ff", "#ffffff"]) },
  },
  dracula: {
    name: "Drácula",
    theme: { background: "#282a36", foreground: "#f8f8f2", cursor: "#f8f8f2", selectionBackground: "#44475a", ...ansi(["#21222c", "#ff5555", "#50fa7b", "#f1fa8c", "#bd93f9", "#ff79c6", "#8be9fd", "#f8f8f2", "#6272a4", "#ff6e6e", "#69ff94", "#ffffa5", "#d6acff", "#ff92df", "#a4ffff", "#ffffff"]) },
  },
  nord: {
    name: "Nord",
    theme: { background: "#2e3440", foreground: "#d8dee9", cursor: "#d8dee9", selectionBackground: "#434c5e", ...ansi(["#3b4252", "#bf616a", "#a3be8c", "#ebcb8b", "#81a1c1", "#b48ead", "#88c0d0", "#e5e9f0", "#4c566a", "#bf616a", "#a3be8c", "#ebcb8b", "#81a1c1", "#b48ead", "#8fbcbb", "#eceff4"]) },
  },
  "solarized-dark": {
    name: "Solarizado oscuro",
    theme: { background: "#002b36", foreground: "#93a1a1", cursor: "#93a1a1", selectionBackground: "#073642", ...ansi(["#073642", "#dc322f", "#859900", "#b58900", "#268bd2", "#d33682", "#2aa198", "#eee8d5", "#002b36", "#cb4b16", "#586e75", "#657b83", "#839496", "#6c71c4", "#93a1a1", "#fdf6e3"]) },
  },
  "solarized-light": {
    name: "Solarizado claro",
    theme: { background: "#fdf6e3", foreground: "#586e75", cursor: "#586e75", selectionBackground: "#eee8d5", ...ansi(["#073642", "#dc322f", "#859900", "#b58900", "#268bd2", "#d33682", "#2aa198", "#eee8d5", "#002b36", "#cb4b16", "#586e75", "#657b83", "#839496", "#6c71c4", "#93a1a1", "#fdf6e3"]) },
  },
  monokai: {
    name: "Monokai",
    theme: { background: "#272822", foreground: "#f8f8f2", cursor: "#f8f8f0", selectionBackground: "#49483e", ...ansi(["#272822", "#f92672", "#a6e22e", "#f4bf75", "#66d9ef", "#ae81ff", "#a1efe4", "#f8f8f2", "#75715e", "#f92672", "#a6e22e", "#f4bf75", "#66d9ef", "#ae81ff", "#a1efe4", "#f9f8f5"]) },
  },
  "one-dark": {
    name: "One Dark",
    theme: { background: "#282c34", foreground: "#abb2bf", cursor: "#528bff", selectionBackground: "#3e4451", ...ansi(["#282c34", "#e06c75", "#98c379", "#e5c07b", "#61afef", "#c678dd", "#56b6c2", "#abb2bf", "#5c6370", "#e06c75", "#98c379", "#e5c07b", "#61afef", "#c678dd", "#56b6c2", "#ffffff"]) },
  },
  "tokyo-night": {
    name: "Tokyo Night",
    theme: { background: "#1a1b26", foreground: "#c0caf5", cursor: "#c0caf5", selectionBackground: "#33467c", ...ansi(["#15161e", "#f7768e", "#9ece6a", "#e0af68", "#7aa2f7", "#bb9af7", "#7dcfff", "#a9b1d6", "#414868", "#f7768e", "#9ece6a", "#e0af68", "#7aa2f7", "#bb9af7", "#7dcfff", "#c0caf5"]) },
  },
  catppuccin: {
    name: "Catppuccin",
    theme: { background: "#1e1e2e", foreground: "#cdd6f4", cursor: "#f5e0dc", selectionBackground: "#585b70", ...ansi(["#45475a", "#f38ba8", "#a6e3a1", "#f9e2af", "#89b4fa", "#f5c2e7", "#94e2d5", "#bac2de", "#585b70", "#f38ba8", "#a6e3a1", "#f9e2af", "#89b4fa", "#f5c2e7", "#94e2d5", "#a6adc8"]) },
  },
  "gruvbox-dark": {
    name: "Gruvbox oscuro",
    theme: { background: "#282828", foreground: "#ebdbb2", cursor: "#ebdbb2", selectionBackground: "#504945", ...ansi(["#282828", "#cc241d", "#98971a", "#d79921", "#458588", "#b16286", "#689d6a", "#a89984", "#928374", "#fb4934", "#b8bb26", "#fabd2f", "#83a598", "#d3869b", "#8ec07c", "#ebdbb2"]) },
  },
  "gruvbox-light": {
    name: "Gruvbox claro",
    theme: { background: "#fbf1c7", foreground: "#3c3836", cursor: "#3c3836", selectionBackground: "#d5c4a1", ...ansi(["#fbf1c7", "#cc241d", "#98971a", "#d79921", "#458588", "#b16286", "#689d6a", "#7c6f64", "#928374", "#9d0006", "#79740e", "#b57614", "#076678", "#8f3f71", "#427b58", "#3c3836"]) },
  },
  "material-dark": {
    name: "Material",
    theme: { background: "#263238", foreground: "#eeffff", cursor: "#ffcc00", selectionBackground: "#37474f", ...ansi(["#546e7a", "#ff5370", "#c3e88d", "#ffcb6b", "#82aaff", "#c792ea", "#89ddff", "#ffffff", "#546e7a", "#ff5370", "#c3e88d", "#ffcb6b", "#82aaff", "#c792ea", "#89ddff", "#ffffff"]) },
  },
  "one-light": {
    name: "One Light",
    theme: { background: "#fafafa", foreground: "#383a42", cursor: "#526fff", selectionBackground: "#e5e5e6", ...ansi(["#383a42", "#e45649", "#50a14f", "#c18401", "#0184bc", "#a626a4", "#0997b3", "#fafafa", "#4f525e", "#e06c75", "#98c379", "#e5c07b", "#61afef", "#c678dd", "#56b6c2", "#ffffff"]) },
  },
  "github-light": {
    name: "GitHub claro",
    theme: { background: "#ffffff", foreground: "#24292f", cursor: "#0969da", selectionBackground: "#ddf4ff", ...ansi(["#24292f", "#cf222e", "#116329", "#4d2d00", "#0969da", "#8250df", "#1b7c83", "#6e7781", "#57606a", "#a40e26", "#1a7f37", "#633c01", "#218bff", "#a475f9", "#3192aa", "#8c959f"]) },
  },
  matrix: {
    name: "Fósforo",
    theme: { background: "#050805", foreground: "#33ff66", cursor: "#33ff66", selectionBackground: "#1a4d26", ...ansi(["#050805", "#ff5555", "#33ff66", "#ccff33", "#33ccff", "#cc66ff", "#33ffcc", "#b3ffc6", "#1f6630", "#ff7777", "#66ff8c", "#e0ff66", "#66d9ff", "#d98cff", "#66ffd9", "#e6ffec"]) },
  },
  "flexoki-dark": {
    name: "Flexoki oscuro",
    theme: { background: "#100f0f", foreground: "#cecdc3", cursor: "#cecdc3", selectionBackground: "#403e3c", ...ansi(["#100f0f", "#d14d41", "#879a39", "#d0a215", "#4385be", "#ce5d97", "#3aa99f", "#878580", "#575653", "#af3029", "#66800b", "#ad8301", "#205ea6", "#a02f6f", "#24837b", "#cecdc3"]) },
  },
  "flexoki-light": {
    name: "Flexoki claro",
    theme: { background: "#fffcf0", foreground: "#100f0f", cursor: "#100f0f", selectionBackground: "#e6e4d9", ...ansi(["#100f0f", "#af3029", "#66800b", "#ad8301", "#205ea6", "#a02f6f", "#24837b", "#6f6e69", "#b7b5ac", "#d14d41", "#879a39", "#d0a215", "#4385be", "#ce5d97", "#3aa99f", "#cecdc3"]) },
  },
  "kanagawa-wave": {
    name: "Kanagawa Wave",
    theme: { background: "#1f1f28", foreground: "#dcd7ba", cursor: "#c8c093", selectionBackground: "#2d4f67", ...ansi(["#090618", "#c34043", "#76946a", "#c0a36e", "#7e9cd8", "#957fb8", "#6a9589", "#c8c093", "#727169", "#e82424", "#98bb6c", "#e6c384", "#7fb4ca", "#938aa9", "#7aa89f", "#dcd7ba"]) },
  },
  "kanagawa-dragon": {
    name: "Kanagawa Dragon",
    theme: { background: "#181616", foreground: "#c5c9c5", cursor: "#c8c093", selectionBackground: "#2d4f67", ...ansi(["#0d0c0c", "#c4746e", "#8a9a7b", "#c4b28a", "#8ba4b0", "#a292a3", "#8ea4a2", "#c8c093", "#a6a69c", "#e46876", "#87a987", "#e6c384", "#7fb4ca", "#938aa9", "#7aa89f", "#c5c9c5"]) },
  },
  "kanagawa-lotus": {
    name: "Kanagawa Lotus",
    theme: { background: "#f2ecbc", foreground: "#545464", cursor: "#43436c", selectionBackground: "#c9cbd1", ...ansi(["#1f1f28", "#c84053", "#6f894e", "#77713f", "#4d699b", "#b35b79", "#597b75", "#545464", "#8a8980", "#d7474b", "#6e915f", "#836f4a", "#6693bf", "#624c83", "#5e857a", "#43436c"]) },
  },
  "everforest-dark": {
    name: "Everforest oscuro",
    theme: { background: "#2d353b", foreground: "#d3c6aa", cursor: "#d3c6aa", selectionBackground: "#475258", ...ansi(["#475258", "#e67e80", "#a7c080", "#dbbc7f", "#7fbbb3", "#d699b6", "#83c092", "#d3c6aa", "#5c6a72", "#e67e80", "#a7c080", "#dbbc7f", "#7fbbb3", "#d699b6", "#83c092", "#d3c6aa"]) },
  },
  "everforest-light": {
    name: "Everforest claro",
    theme: { background: "#fdf6e3", foreground: "#5c6a72", cursor: "#5c6a72", selectionBackground: "#e6e2cc", ...ansi(["#5c6a72", "#f85552", "#8da101", "#dfa000", "#3a94c5", "#df69ba", "#35a77c", "#dfddc8", "#829181", "#f85552", "#8da101", "#dfa000", "#3a94c5", "#df69ba", "#35a77c", "#fdf6e3"]) },
  },
  "night-owl": {
    name: "Night Owl",
    theme: { background: "#011627", foreground: "#d6deeb", cursor: "#80a4c2", selectionBackground: "#1d3b53", ...ansi(["#011627", "#ef5350", "#22da6e", "#addb67", "#82aaff", "#c792ea", "#21c7a8", "#ffffff", "#575656", "#ef5350", "#22da6e", "#ffeb95", "#82aaff", "#c792ea", "#7fdbca", "#ffffff"]) },
  },
  "light-owl": {
    name: "Light Owl",
    theme: { background: "#fbfbfb", foreground: "#403f53", cursor: "#90a7b2", selectionBackground: "#e0e0e0", ...ansi(["#403f53", "#de3d3b", "#08916a", "#e0af02", "#288ed7", "#d6438a", "#2aa298", "#f0f0f0", "#989fb1", "#de3d3b", "#08916a", "#daaa01", "#288ed7", "#d6438a", "#2aa298", "#f0f0f0"]) },
  },
  "aura": {
    name: "Aura",
    theme: { background: "#15141b", foreground: "#edecee", cursor: "#a277ff", selectionBackground: "#3d375e", ...ansi(["#110f18", "#ff6767", "#61ffca", "#ffca85", "#a277ff", "#a277ff", "#61ffca", "#edecee", "#4d4d4d", "#ff6767", "#61ffca", "#ffca85", "#a277ff", "#a277ff", "#61ffca", "#edecee"]) },
  },
  "rose-pine": {
    name: "Rosé Pine",
    theme: { background: "#191724", foreground: "#e0def4", cursor: "#524f67", selectionBackground: "#403d52", ...ansi(["#26233a", "#eb6f92", "#31748f", "#f6c177", "#9ccfd8", "#c4a7e7", "#ebbcba", "#e0def4", "#6e6a86", "#eb6f92", "#31748f", "#f6c177", "#9ccfd8", "#c4a7e7", "#ebbcba", "#e0def4"]) },
  },
  "rose-pine-moon": {
    name: "Rosé Pine Moon",
    theme: { background: "#232136", foreground: "#e0def4", cursor: "#59546d", selectionBackground: "#44415a", ...ansi(["#393552", "#eb6f92", "#3e8fb0", "#f6c177", "#9ccfd8", "#c4a7e7", "#ea9a97", "#e0def4", "#6e6a86", "#eb6f92", "#3e8fb0", "#f6c177", "#9ccfd8", "#c4a7e7", "#ea9a97", "#e0def4"]) },
  },
  "rose-pine-dawn": {
    name: "Rosé Pine Dawn",
    theme: { background: "#faf4ed", foreground: "#575279", cursor: "#9893a5", selectionBackground: "#dfdad9", ...ansi(["#f2e9e1", "#b4637a", "#286983", "#ea9d34", "#56949f", "#907aa9", "#d7827e", "#575279", "#9893a5", "#b4637a", "#286983", "#ea9d34", "#56949f", "#907aa9", "#d7827e", "#575279"]) },
  },
  "cobalt2": {
    name: "Cobalt2",
    theme: { background: "#193549", foreground: "#ffffff", cursor: "#ffc600", selectionBackground: "#185294", ...ansi(["#000000", "#ff0000", "#38de21", "#ffe50a", "#1460d2", "#ff005d", "#00bbbb", "#bbbbbb", "#555555", "#f40e17", "#3bd01d", "#edc809", "#5555ff", "#ff55ff", "#6ae3fa", "#ffffff"]) },
  },
  "ayu-dark": {
    name: "Ayu oscuro",
    theme: { background: "#0b0e14", foreground: "#bfbdb6", cursor: "#e6b450", selectionBackground: "#273747", ...ansi(["#11151c", "#ea6c73", "#7fd962", "#f9af4f", "#53bdfa", "#cda1fa", "#90e1c6", "#c7c7c7", "#686868", "#f07178", "#aad94c", "#ffb454", "#59c2ff", "#d2a6ff", "#95e6cb", "#ffffff"]) },
  },
  "ayu-light": {
    name: "Ayu claro",
    theme: { background: "#fcfcfc", foreground: "#5c6166", cursor: "#ffaa33", selectionBackground: "#d1e4f4", ...ansi(["#000000", "#ea6c6d", "#6cbf43", "#eca944", "#3199e1", "#9e75c7", "#46ba94", "#bababa", "#686868", "#f07171", "#86b300", "#f2ae49", "#399ee6", "#a37acc", "#4cbf99", "#d1d1d1"]) },
  },
  "cyberpunk": {
    name: "Cyberpunk",
    theme: { background: "#332a57", foreground: "#e5e5e5", cursor: "#21f6bc", selectionBackground: "#c1deff", ...ansi(["#000000", "#ff7092", "#00fbac", "#fffa6a", "#00bfff", "#df95ff", "#86cbfe", "#ffffff", "#575656", "#ff8aa4", "#21f6bc", "#fff787", "#1bccfd", "#e6aefe", "#99d6fc", "#ffffff"]) },
  },
  "synthwave": {
    name: "Synthwave 84",
    theme: { background: "#262335", foreground: "#ffffff", cursor: "#f97e72", selectionBackground: "#463465", ...ansi(["#262335", "#fe4450", "#72f1b8", "#fede5d", "#03edf9", "#ff7edb", "#03edf9", "#ffffff", "#614d85", "#fe4450", "#72f1b8", "#f97e72", "#03edf9", "#ff7edb", "#03edf9", "#ffffff"]) },
  },
  "catppuccin-latte": {
    name: "Catppuccin Latte",
    theme: { background: "#eff1f5", foreground: "#4c4f69", cursor: "#dc8a78", selectionBackground: "#acb0be", ...ansi(["#5c5f77", "#d20f39", "#40a02b", "#df8e1d", "#1e66f5", "#ea76cb", "#179299", "#acb0be", "#6c6f85", "#d20f39", "#40a02b", "#df8e1d", "#1e66f5", "#ea76cb", "#179299", "#bcc0cc"]) },
  },
  "catppuccin-frappe": {
    name: "Catppuccin Frappé",
    theme: { background: "#303446", foreground: "#c6d0f5", cursor: "#f2d5cf", selectionBackground: "#626880", ...ansi(["#51576d", "#e78284", "#a6d189", "#e5c890", "#8caaee", "#f4b8e4", "#81c8be", "#b5bfe2", "#626880", "#e78284", "#a6d189", "#e5c890", "#8caaee", "#f4b8e4", "#81c8be", "#a5adce"]) },
  },
  "catppuccin-macchiato": {
    name: "Catppuccin Macchiato",
    theme: { background: "#24273a", foreground: "#cad3f5", cursor: "#f4dbd6", selectionBackground: "#5b6078", ...ansi(["#494d64", "#ed8796", "#a6da95", "#eed49f", "#8aadf4", "#f5bde6", "#8bd5ca", "#b8c0e0", "#5b6078", "#ed8796", "#a6da95", "#eed49f", "#8aadf4", "#f5bde6", "#8bd5ca", "#a5adcb"]) },
  },
  "tokyo-day": {
    name: "Tokyo Day",
    theme: { background: "#e1e2e7", foreground: "#3760bf", cursor: "#3760bf", selectionBackground: "#b6bfe2", ...ansi(["#e9e9ed", "#f52a65", "#587539", "#8c6c3e", "#2e7de9", "#9854f1", "#007197", "#6172b0", "#a1a6c5", "#f52a65", "#587539", "#8c6c3e", "#2e7de9", "#9854f1", "#007197", "#3760bf"]) },
  },
  "nord-light": {
    name: "Nord claro",
    theme: { background: "#e5e9f0", foreground: "#414858", cursor: "#7bb3c3", selectionBackground: "#d8dee9", ...ansi(["#2c3344", "#cb5c69", "#8fbcbb", "#e1a666", "#81a1c1", "#b48ead", "#88c0d0", "#5d6c7e", "#4c566a", "#bf616a", "#a3be8c", "#d08770", "#5e81ac", "#b48ead", "#8fbcbb", "#eceff4"]) },
  },
  "material-light": {
    name: "Material claro",
    theme: { background: "#fafafa", foreground: "#546e7a", cursor: "#272727", selectionBackground: "#cceae7", ...ansi(["#000000", "#e53935", "#91b859", "#ffb62c", "#6182b8", "#7c4dff", "#39adb5", "#ffffff", "#aabfc9", "#e53935", "#91b859", "#ffb62c", "#6182b8", "#7c4dff", "#39adb5", "#ffffff"]) },
  },
  "palenight": {
    name: "Palenight",
    theme: { background: "#292d3e", foreground: "#a6accd", cursor: "#ffcc00", selectionBackground: "#444267", ...ansi(["#292d3e", "#f07178", "#c3e88d", "#ffcb6b", "#82aaff", "#c792ea", "#89ddff", "#d0d0d0", "#434758", "#ff8b92", "#ddffa7", "#ffe585", "#9cc4ff", "#e1acff", "#a3f7ff", "#ffffff"]) },
  },
  "github-dark": {
    name: "GitHub oscuro",
    theme: { background: "#0d1117", foreground: "#e6edf3", cursor: "#2f81f7", selectionBackground: "#264f78", ...ansi(["#484f58", "#ff7b72", "#3fb950", "#d29922", "#58a6ff", "#bc8cff", "#39c5cf", "#b1bac4", "#6e7681", "#ffa198", "#56d364", "#e3b341", "#79c0ff", "#d2a8ff", "#56d4dd", "#ffffff"]) },
  },
  "snazzy": {
    name: "Snazzy",
    theme: { background: "#282a36", foreground: "#eff0eb", cursor: "#97979b", selectionBackground: "#3e404d", ...ansi(["#282a36", "#ff5c57", "#5af78e", "#f3f99d", "#57c7ff", "#ff6ac1", "#9aedfe", "#f1f1f0", "#686868", "#ff5c57", "#5af78e", "#f3f99d", "#57c7ff", "#ff6ac1", "#9aedfe", "#f1f1f0"]) },
  },
  "tomorrow-night": {
    name: "Tomorrow Night",
    theme: { background: "#1d1f21", foreground: "#c5c8c6", cursor: "#c5c8c6", selectionBackground: "#373b41", ...ansi(["#1d1f21", "#cc6666", "#b5bd68", "#f0c674", "#81a2be", "#b294bb", "#8abeb7", "#c5c8c6", "#969896", "#cc6666", "#b5bd68", "#f0c674", "#81a2be", "#b294bb", "#8abeb7", "#ffffff"]) },
  },
  "oceanic-next": {
    name: "Oceanic Next",
    theme: { background: "#1b2b34", foreground: "#c0c5ce", cursor: "#c0c5ce", selectionBackground: "#343d46", ...ansi(["#343d46", "#ec5f67", "#99c794", "#fac863", "#6699cc", "#c594c5", "#5fb3b3", "#c0c5ce", "#65737e", "#ec5f67", "#99c794", "#fac863", "#6699cc", "#c594c5", "#5fb3b3", "#d8dee9"]) },
  },
  "horizon": {
    name: "Horizon",
    theme: { background: "#1c1e26", foreground: "#d5d8da", cursor: "#e95678", selectionBackground: "#2e303e", ...ansi(["#16161c", "#e95678", "#29d398", "#fab795", "#26bbd9", "#ee64ac", "#59e1e3", "#d5d8da", "#6c6f93", "#ec6a88", "#3fdaa4", "#fbc3a7", "#3fc4de", "#f075b5", "#6be4e6", "#d5d8da"]) },
  },
  "iceberg": {
    name: "Iceberg",
    theme: { background: "#161821", foreground: "#c6c8d1", cursor: "#c6c8d1", selectionBackground: "#272c42", ...ansi(["#1e2132", "#e27878", "#b4be82", "#e2a478", "#84a0c6", "#a093c7", "#89b8c2", "#c6c8d1", "#6b7089", "#e98989", "#c0ca8e", "#e9b189", "#91acd1", "#ada0d3", "#95c4ce", "#d2d4de"]) },
  },
  "zenburn": {
    name: "Zenburn",
    theme: { background: "#3f3f3f", foreground: "#dcdccc", cursor: "#73635a", selectionBackground: "#21322f", ...ansi(["#4d4d4d", "#705050", "#60b48a", "#f0dfaf", "#506070", "#dc8cc3", "#8cd0d3", "#dcdccc", "#709080", "#dca3a3", "#c3bf9f", "#e0cf9f", "#94bff3", "#ec93d3", "#93e0e3", "#ffffff"]) },
  },
  "hacker-green": {
    name: "Hacker verde",
    theme: { background: "#0a0f0a", foreground: "#33ff66", cursor: "#33ff66", selectionBackground: "#1a4d26", ...ansi(["#0a0f0a", "#ff3b3b", "#33ff66", "#c8ff33", "#33c8ff", "#c866ff", "#33ffd9", "#b3ffc6", "#1f6630", "#ff6b6b", "#66ff8c", "#e0ff66", "#66d9ff", "#d98cff", "#66ffe0", "#e6ffec"]) },
  },
  "hacker-blue": {
    name: "Hacker azul",
    theme: { background: "#020812", foreground: "#2fb6ff", cursor: "#2fb6ff", selectionBackground: "#0d3a5c", ...ansi(["#020812", "#ff4d6d", "#2bd99f", "#ffd166", "#2fb6ff", "#b48cff", "#5ce1ff", "#cfe9ff", "#1d4a6e", "#ff7a90", "#5be8b5", "#ffe08a", "#6ccaff", "#cab0ff", "#8aeaff", "#ffffff"]) },
  },
  "hacker-red": {
    name: "Hacker rojo",
    theme: { background: "#120404", foreground: "#ff4d4d", cursor: "#ff4d4d", selectionBackground: "#4d1414", ...ansi(["#120404", "#ff4d4d", "#4dd17a", "#ffb84d", "#4d9fff", "#ff4dc4", "#4dd1d1", "#ffcccc", "#661f1f", "#ff7a7a", "#7ae09b", "#ffcc7a", "#7ab8ff", "#ff7ad4", "#7ae0e0", "#ffffff"]) },
  },
  "homebrew": {
    name: "Homebrew",
    theme: { background: "#000000", foreground: "#00ff00", cursor: "#23ff18", selectionBackground: "#083905", ...ansi(["#000000", "#990000", "#00a600", "#999900", "#0000b2", "#b200b2", "#00a6b2", "#bfbfbf", "#666666", "#e50000", "#00d900", "#e5e500", "#0000ff", "#e500e5", "#00e5e5", "#e5e5e5"]) },
  },
  "pro": {
    name: "Pro",
    theme: { background: "#000000", foreground: "#f2f2f2", cursor: "#4d4d4d", selectionBackground: "#414141", ...ansi(["#000000", "#990000", "#00a600", "#999900", "#2009db", "#b200b2", "#00a6b2", "#bfbfbf", "#666666", "#e50000", "#00d900", "#e5e500", "#0000ff", "#e500e5", "#00e5e5", "#e5e5e5"]) },
  },
  "ocean": {
    name: "Océano",
    theme: { background: "#224fbc", foreground: "#ffffff", cursor: "#7f7f7f", selectionBackground: "#216dff", ...ansi(["#000000", "#990000", "#00a600", "#999900", "#0000b2", "#b200b2", "#00a6b2", "#bfbfbf", "#666666", "#e50000", "#00d900", "#e5e500", "#0000ff", "#e500e5", "#00e5e5", "#e5e5e5"]) },
  },
  "red-sands": {
    name: "Arenas rojas",
    theme: { background: "#7a251e", foreground: "#d7c9a7", cursor: "#ffffff", selectionBackground: "#a4a390", ...ansi(["#000000", "#ff3f00", "#00bb00", "#e7b000", "#0072ff", "#bb00bb", "#00bbbb", "#bbbbbb", "#555555", "#bb0000", "#00bb00", "#e7b000", "#0072ae", "#ff55ff", "#55ffff", "#ffffff"]) },
  },
  "grass": {
    name: "Pasto",
    theme: { background: "#13773d", foreground: "#fff0a5", cursor: "#8c2800", selectionBackground: "#b64926", ...ansi(["#000000", "#bb0000", "#00bb00", "#e7b000", "#0000a3", "#950062", "#00bbbb", "#bbbbbb", "#555555", "#bb0000", "#00bb00", "#e7b000", "#0000bb", "#ff55ff", "#55ffff", "#ffffff"]) },
  },
  "man-page": {
    name: "Página de manual",
    theme: { background: "#fef49c", foreground: "#000000", cursor: "#7f7f7f", selectionBackground: "#a4c9cd", ...ansi(["#000000", "#cc0000", "#00a600", "#999900", "#0000b2", "#b200b2", "#00a6b2", "#cccccc", "#666666", "#e50000", "#00d900", "#e5e500", "#0000ff", "#e500e5", "#00e5e5", "#e5e5e5"]) },
  },
  "novel": {
    name: "Novela",
    theme: { background: "#dfdbc3", foreground: "#3b2322", cursor: "#73635a", selectionBackground: "#a4a390", ...ansi(["#000000", "#cc0000", "#009600", "#d06b00", "#0000cc", "#cc00cc", "#0087cc", "#cccccc", "#808080", "#cc0000", "#009600", "#d06b00", "#0000cc", "#cc00cc", "#0087cc", "#ffffff"]) },
  },
  "tango": {
    name: "Tango",
    theme: { background: "#2e3436", foreground: "#d3d7cf", cursor: "#d3d7cf", selectionBackground: "#555753", ...ansi(["#2e3436", "#cc0000", "#4e9a06", "#c4a000", "#3465a4", "#75507b", "#06989a", "#d3d7cf", "#555753", "#ef2929", "#8ae234", "#fce94f", "#729fcf", "#ad7fa8", "#34e2e2", "#eeeeec"]) },
  },
};

export function schemeFor(id: string, appScheme: string, appTheme = "") {
  const paired = id === "auto" ? themeTerm(appTheme) : undefined;
  if (paired && SCHEMES[paired]) return SCHEMES[paired].theme;
  if (id === "auto" || !SCHEMES[id]) return SCHEMES[appScheme === "dark" ? "nexo-dark" : "nexo-light"].theme;
  return SCHEMES[id].theme;
}

export const FONTS = ["Cascadia Mono", "Cascadia Code", "Consolas", "JetBrains Mono", "Fira Code", "Source Code Pro", "SF Mono", "Menlo", "Courier New", "Lucida Console"];

/** "Oscuro" or "Claro", from how bright the background is. */
export function schemeKind(bg = "#000000") {
  const n = parseInt(bg.slice(1, 7), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 140 ? "Claro" : "Oscuro";
}
