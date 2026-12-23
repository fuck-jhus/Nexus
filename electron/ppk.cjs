// Converts PuTTY .ppk keys (v2 and v3) to OpenSSH format, which ssh2 reads.
const crypto = require("node:crypto");

function reader(buf) {
  let o = 0;
  const str = () => {
    const n = buf.readUInt32BE(o);
    const v = buf.subarray(o + 4, o + 4 + n);
    o += 4 + n;
    return v;
  };
  return { str };
}

const sshString = (b) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(b.length);
  return Buffer.concat([len, b]);
};
const u32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};

function fields(text) {
  const lines = text.replace(/\r/g, "").split("\n");
  const out = {};
  for (let i = 0; i < lines.length; i++) {
    const m = /^([\w-]+):\s?(.*)$/.exec(lines[i]);
    if (!m) continue;
    if (m[1] === "Public-Lines" || m[1] === "Private-Lines") {
      const n = Number(m[2]);
      out[m[1]] = lines.slice(i + 1, i + 1 + n).join("");
      i += n;
    } else out[m[1]] = m[2];
  }
  return out;
}

function decrypt(f, version, passphrase, priv) {
  if (f.Encryption === "none") return priv;
  if (f.Encryption !== "aes256-cbc") throw new Error("Cifrado de .ppk no soportado.");
  if (!passphrase) throw Object.assign(new Error("Esta clave está protegida con una frase de paso."), { code: "PASSPHRASE" });
  let key, iv;
  if (version === 2) {
    const p = Buffer.from(passphrase);
    const h = (seq) => crypto.createHash("sha1").update(Buffer.concat([u32(seq), p])).digest();
    key = Buffer.concat([h(0), h(1)]).subarray(0, 32);
    iv = Buffer.alloc(16);
  } else {
    const { argon2id, argon2i, argon2d } = require("@noble/hashes/argon2");
    const fn = { Argon2id: argon2id, Argon2i: argon2i, Argon2d: argon2d }[f["Key-Derivation"]];
    if (!fn) throw new Error("Derivación de clave .ppk no soportada.");
    const out = Buffer.from(
      fn(Buffer.from(passphrase), Buffer.from(f["Argon2-Salt"], "hex"), {
        t: Number(f["Argon2-Passes"]),
        m: Number(f["Argon2-Memory"]),
        p: Number(f["Argon2-Parallelism"]),
        dkLen: 80,
      }),
    );
    key = out.subarray(0, 32);
    iv = out.subarray(32, 48);
  }
  const d = crypto.createDecipheriv("aes-256-cbc", key, iv);
  d.setAutoPadding(false);
  return Buffer.concat([d.update(priv), d.final()]);
}

function ppkToOpenSSH(text, passphrase) {
  const head = /^PuTTY-User-Key-File-(\d): (\S+)/m.exec(text);
  if (!head) return null;
  const version = Number(head[1]);
  const f = fields(text);
  const type = head[2];
  const pub = Buffer.from(f["Public-Lines"] || "", "base64");
  const priv = decrypt(f, version, passphrase, Buffer.from(f["Private-Lines"] || "", "base64"));
  const P = reader(pub);
  const S = reader(priv);
  P.str(); // key type
  let body;
  if (type === "ssh-ed25519") {
    const A = P.str();
    const k = S.str();
    body = [sshString(Buffer.from(type)), sshString(A), sshString(Buffer.concat([k, A]))];
  } else if (type === "ssh-rsa") {
    const e = P.str(), n = P.str();
    const d = S.str(), p = S.str(), q = S.str(), iqmp = S.str();
    body = [sshString(Buffer.from(type)), sshString(n), sshString(e), sshString(d), sshString(iqmp), sshString(p), sshString(q)];
  } else if (type.startsWith("ecdsa-sha2-")) {
    const curve = P.str(), Q = P.str();
    const d = S.str();
    body = [sshString(Buffer.from(type)), sshString(curve), sshString(Q), sshString(d)];
  } else throw new Error(`Tipo de clave .ppk no soportado: ${type}.`);
  const check = crypto.randomBytes(4);
  let section = Buffer.concat([check, check, ...body, sshString(Buffer.from(f.Comment || ""))]);
  const pad = [];
  for (let i = 1; (section.length + pad.length) % 8; i++) pad.push(i);
  section = Buffer.concat([section, Buffer.from(pad)]);
  const blob = Buffer.concat([
    Buffer.from("openssh-key-v1\0"),
    sshString(Buffer.from("none")),
    sshString(Buffer.from("none")),
    sshString(Buffer.alloc(0)),
    u32(1),
    sshString(pub),
    sshString(section),
  ]);
  const b64 = blob.toString("base64").replace(/.{1,70}/g, "$&\n");
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${b64}-----END OPENSSH PRIVATE KEY-----\n`;
}

module.exports = { ppkToOpenSSH };
