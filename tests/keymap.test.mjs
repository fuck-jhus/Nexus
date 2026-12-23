import test from "node:test";
import assert from "node:assert";
import { toStrokes, cleanPaste, KEY } from "../src/lib/keymap.mjs";

const codes = (text, layout) => toStrokes(text, layout).strokes.map((s) => [s.code, s.mods.join("+")].join(":"));

test("US command line", () => {
  const { strokes, unsupported } = toStrokes("ls -la | grep 'A'", "us");
  assert.deepEqual(unsupported, []);
  assert.equal(strokes.find((s) => s.char === "|").code, "Backslash");
  assert.deepEqual(strokes.find((s) => s.char === "A").mods, ["ShiftLeft"]);
});

test("Spanish layout puts symbols on their keys", () => {
  assert.deepEqual(codes("|@/", "es"), ["Digit1:AltRight", "Digit2:AltRight", "Digit7:ShiftLeft"]);
  assert.deepEqual(codes("~", "es"), ["Digit4:AltRight", "Space:"]);
  assert.deepEqual(codes("á", "es"), ["Quote:", "KeyA:"]);
});

test("Latin American @ and German / French letters", () => {
  assert.deepEqual(codes("@", "latam"), ["KeyQ:AltRight"]);
  assert.deepEqual(codes("yz", "de"), ["KeyZ:", "KeyY:"]);
  assert.deepEqual(codes("am", "fr"), ["KeyQ:", "Semicolon:"]);
});

test("newlines become Enter and tabs Tab", () => {
  const s = toStrokes("a\r\nb\tc", "us").strokes.map((s) => s.keysym);
  assert.deepEqual(s, [97, KEY.Enter, 98, KEY.Tab, 99]);
});

test("unsupported characters are reported but still sent", () => {
  const { strokes, unsupported } = toStrokes("ñ", "us");
  assert.deepEqual(unsupported, ["ñ"]);
  assert.equal(strokes[0].code, undefined);
});

test("paste cleanup", () => {
  assert.equal(cleanPaste("echo “hola” ok\r\n\r\n"), 'echo "hola" ok');
});
