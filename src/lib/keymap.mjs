// Turns text into key presses for the layout configured on the remote console.
// VNC consoles of hypervisors (QEMU) use physical key codes, so each character
// needs the key and modifiers that produce it on that layout.

export const LAYOUTS = {
  us: "Inglés (EE. UU.)",
  es: "Español (España)",
  latam: "Español (Latinoamérica)",
  de: "Alemán",
  fr: "Francés",
};

export const KEY = {
  Enter: 0xff0d,
  Tab: 0xff09,
  Backspace: 0xff08,
  Escape: 0xff1b,
  Delete: 0xffff,
  Home: 0xff50,
  End: 0xff57,
  PageUp: 0xff55,
  PageDown: 0xff56,
  ArrowLeft: 0xff51,
  ArrowUp: 0xff52,
  ArrowRight: 0xff53,
  ArrowDown: 0xff54,
  ShiftLeft: 0xffe1,
  ControlLeft: 0xffe3,
  AltLeft: 0xffe9,
  AltRight: 0xfe03,
  MetaLeft: 0xffeb,
};
for (let i = 1; i <= 12; i++) KEY[`F${i}`] = 0xffbd + i;

const DEAD = { "´": 0xfe51, "`": 0xfe50, "^": 0xfe52, "¨": 0xfe57, "~": 0xfe53 };
const COMPOSE = {
  "´": "aáeéiíoóuúyýAÁEÉIÍOÓUÚYÝ",
  "`": "aàeèiìoòuùAÀEÈIÌOÒUÙ",
  "^": "aâeêiîoôuûAÂEÊIÎOÔUÛ",
  "¨": "aäeëiïoöuüyÿAÄEËIÏOÖUÜ",
  "~": "nñaãoõNÑAÃOÕ",
};

export function keysym(char) {
  const n = char.codePointAt(0);
  return n < 256 ? n : 0x01000000 | n;
}

// [code, plain, shift, altgr]; a "*" suffix marks a dead key.
const TABLES = {
  us: [
    ["Backquote", "`", "~"], ["Digit1", "1", "!"], ["Digit2", "2", "@"], ["Digit3", "3", "#"],
    ["Digit4", "4", "$"], ["Digit5", "5", "%"], ["Digit6", "6", "^"], ["Digit7", "7", "&"],
    ["Digit8", "8", "*"], ["Digit9", "9", "("], ["Digit0", "0", ")"], ["Minus", "-", "_"],
    ["Equal", "=", "+"], ["BracketLeft", "[", "{"], ["BracketRight", "]", "}"], ["Backslash", "\\", "|"],
    ["Semicolon", ";", ":"], ["Quote", "'", '"'], ["Comma", ",", "<"], ["Period", ".", ">"], ["Slash", "/", "?"],
  ],
  es: [
    ["Backquote", "º", "ª", "\\"], ["Digit1", "1", "!", "|"], ["Digit2", "2", '"', "@"], ["Digit3", "3", "·", "#"],
    ["Digit4", "4", "$", "~*"], ["Digit5", "5", "%", "€"], ["Digit6", "6", "&", "¬"], ["Digit7", "7", "/"],
    ["Digit8", "8", "("], ["Digit9", "9", ")"], ["Digit0", "0", "="], ["Minus", "'", "?"], ["Equal", "¡", "¿"],
    ["BracketLeft", "`*", "^*", "["], ["BracketRight", "+", "*", "]"], ["Semicolon", "ñ", "Ñ"],
    ["Quote", "´*", "¨*", "{"], ["Backslash", "ç", "Ç", "}"], ["Comma", ",", ";"], ["Period", ".", ":"],
    ["Slash", "-", "_"], ["IntlBackslash", "<", ">"], ["KeyE", null, null, "€"],
  ],
  latam: [
    ["Backquote", "|", "°", "¬"], ["Digit1", "1", "!"], ["Digit2", "2", '"'], ["Digit3", "3", "#"],
    ["Digit4", "4", "$"], ["Digit5", "5", "%"], ["Digit6", "6", "&"], ["Digit7", "7", "/"], ["Digit8", "8", "("],
    ["Digit9", "9", ")"], ["Digit0", "0", "="], ["Minus", "'", "?", "\\"], ["Equal", "¿", "¡"],
    ["BracketLeft", "´*", "¨*"], ["BracketRight", "+", "*", "~"], ["Semicolon", "ñ", "Ñ"],
    ["Quote", "{", "[", "^"], ["Backslash", "}", "]", "`"], ["Comma", ",", ";"], ["Period", ".", ":"],
    ["Slash", "-", "_"], ["IntlBackslash", "<", ">"], ["KeyQ", null, null, "@"],
  ],
  de: [
    ["Backquote", "^*", "°"], ["Digit1", "1", "!"], ["Digit2", "2", '"', "²"], ["Digit3", "3", "§", "³"],
    ["Digit4", "4", "$"], ["Digit5", "5", "%"], ["Digit6", "6", "&"], ["Digit7", "7", "/", "{"],
    ["Digit8", "8", "(", "["], ["Digit9", "9", ")", "]"], ["Digit0", "0", "=", "}"], ["Minus", "ß", "?", "\\"],
    ["Equal", "´*", "`*"], ["BracketLeft", "ü", "Ü"], ["BracketRight", "+", "*", "~"], ["Semicolon", "ö", "Ö"],
    ["Quote", "ä", "Ä"], ["Backslash", "#", "'"], ["Comma", ",", ";"], ["Period", ".", ":"], ["Slash", "-", "_"],
    ["IntlBackslash", "<", ">", "|"], ["KeyQ", null, null, "@"], ["KeyE", null, null, "€"],
  ],
  fr: [
    ["Backquote", "²"], ["Digit1", "&", "1"], ["Digit2", "é", "2", "~*"], ["Digit3", '"', "3", "#"],
    ["Digit4", "'", "4", "{"], ["Digit5", "(", "5", "["], ["Digit6", "-", "6", "|"], ["Digit7", "è", "7", "`*"],
    ["Digit8", "_", "8", "\\"], ["Digit9", "ç", "9", "^"], ["Digit0", "à", "0", "@"], ["Minus", ")", "°", "]"],
    ["Equal", "=", "+", "}"], ["BracketLeft", "^*", "¨*"], ["BracketRight", "$", "£", "¤"], ["Quote", "ù", "%"],
    ["Backslash", "*", "µ"], ["KeyM", ",", "?"], ["Comma", ";", "."], ["Period", ":", "/"], ["Slash", "!", "§"],
    ["IntlBackslash", "<", ">"], ["KeyE", null, null, "€"],
  ],
};
// Letters that sit on a different key than on US QWERTY.
const MOVED = {
  de: { y: "KeyZ", z: "KeyY" },
  fr: { a: "KeyQ", q: "KeyA", z: "KeyW", w: "KeyZ", m: "Semicolon" },
};

const cache = {};
function table(layout) {
  if (cache[layout]) return cache[layout];
  const map = new Map();
  const dead = new Map();
  const put = (char, code, mods) => {
    if (!char) return;
    if (char.length > 1 && char.endsWith("*")) {
      dead.set(char[0], { code, mods });
      return;
    }
    if (!map.has(char)) map.set(char, { code, mods });
  };
  for (const c of "abcdefghijklmnopqrstuvwxyz") {
    const code = MOVED[layout]?.[c] || `Key${c.toUpperCase()}`;
    put(c, code, []);
    put(c.toUpperCase(), code, ["ShiftLeft"]);
  }
  put(" ", "Space", []);
  for (const [code, plain, shift, altgr] of TABLES[layout] || TABLES.us) {
    put(plain, code, []);
    put(shift, code, ["ShiftLeft"]);
    put(altgr, code, ["AltRight"]);
  }
  return (cache[layout] = { map, dead });
}

function stroke(char, key, mods) {
  return { keysym: char.length === 1 ? keysym(char) : key, code: undefined, mods, char };
}

/**
 * Converts text into strokes: { keysym, code, mods }. Characters the layout
 * cannot produce fall back to a keysym without a physical key, which most
 * VNC servers accept but hypervisor consoles may ignore.
 */
export function toStrokes(text, layout = "us") {
  const { map, dead } = table(layout);
  const out = [];
  const unsupported = new Set();
  for (const char of text.replace(/\r\n?/g, "\n")) {
    if (char === "\n") {
      out.push({ keysym: KEY.Enter, code: "Enter", mods: [], char });
      continue;
    }
    if (char === "\t") {
      out.push({ keysym: KEY.Tab, code: "Tab", mods: [], char });
      continue;
    }
    const direct = map.get(char);
    if (direct) {
      out.push({ keysym: keysym(char), code: direct.code, mods: direct.mods, char });
      continue;
    }
    // Dead-key symbol on its own: dead key followed by space.
    if (dead.has(char)) {
      const d = dead.get(char);
      out.push({ keysym: DEAD[char], code: d.code, mods: d.mods, char });
      out.push({ keysym: 32, code: "Space", mods: [], char: " " });
      continue;
    }
    // Accented letter: dead key followed by the base letter.
    let composed = false;
    for (const [accent, pairs] of Object.entries(COMPOSE)) {
      const i = pairs.indexOf(char);
      if (i % 2 === 1 && dead.has(accent) && map.has(pairs[i - 1])) {
        const d = dead.get(accent);
        const base = map.get(pairs[i - 1]);
        out.push({ keysym: DEAD[accent], code: d.code, mods: d.mods, char: accent });
        out.push({ keysym: keysym(pairs[i - 1]), code: base.code, mods: base.mods, char });
        composed = true;
        break;
      }
    }
    if (composed) continue;
    if (/[\u0000-\u001f\u007f]/.test(char)) {
      unsupported.add(char);
      continue;
    }
    unsupported.add(char);
    out.push(stroke(char, 0, []));
  }
  return { strokes: out, unsupported: [...unsupported] };
}

/** Prepare clipboard text the way a terminal paste would. */
export function cleanPaste(text) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[​‌‍﻿]/g, "")
    .replace(/ /g, " ")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\n+$/, "");
}
