const test = require("node:test");
const assert = require("node:assert");
const { retryable } = require("../electron/ssh.cjs");

test("a server that is down or still starting is worth retrying", () => {
  for (const code of ["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH"]) assert.equal(retryable(Object.assign(new Error("x"), { code })), true, code);
  assert.equal(retryable(Object.assign(new Error("timeout"), { level: "client-timeout" })), true);
  assert.equal(retryable(new Error("Timed out while waiting for handshake")), true);
  assert.equal(retryable(new Error("El servidor cerró la conexión SSH.")), true);
});

test("a wrong password or a changed fingerprint is not retried on its own", () => {
  assert.equal(retryable(Object.assign(new Error("All configured authentication methods failed"), { level: "client-authentication" })), false);
  assert.equal(retryable(new Error("Conexión cancelada: no se aceptó la huella del servidor.")), false);
  assert.equal(retryable(new Error("Se canceló la contraseña.")), false);
  assert.equal(retryable(null), false);
});
