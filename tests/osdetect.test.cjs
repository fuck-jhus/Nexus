const test = require("node:test");
const assert = require("node:assert");
const { detectOs } = require("../electron/osdetect.cjs");

test("detects the server system", () => {
  assert.equal(detectOs('Linux\nPRETTY_NAME="Ubuntu 26.04.1 LTS"\nID=ubuntu\nID_LIKE=debian\n'), "ubuntu");
  assert.equal(detectOs('Linux\nID=debian\n'), "debian");
  assert.equal(detectOs('Linux\nID="almalinux"\nID_LIKE="rhel centos fedora"\n'), "alma");
  assert.equal(detectOs('Linux\nID="ol"\nID_LIKE="fedora"\n'), "redhat");
  assert.equal(detectOs('Linux\nID=pop\nID_LIKE="ubuntu debian"\n'), "ubuntu");
  assert.equal(detectOs('Linux\nID="opensuse-tumbleweed"\n'), "opensuse");
  assert.equal(detectOs("Linux\nID=debian\nproxmox\n"), "proxmox");
  assert.equal(detectOs("\r\nMicrosoft Windows [Version 10.0.20348.2340]\r\n"), "windows");
  assert.equal(detectOs("FreeBSD\n"), "freebsd");
  assert.equal(detectOs("Linux\n"), "linux");
  assert.equal(detectOs(""), "");
});
