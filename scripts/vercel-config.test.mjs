import test from "node:test";
import assert from "node:assert/strict";
import { createVercelConfig } from "./build-vercel.mjs";

test("publishing requires a configured real backend origin", () => {
  assert.throws(() => createVercelConfig(), /STORIX_API_ORIGIN/);
});
test("forwards API methods to the backend before the SPA fallback", () => {
  const config = createVercelConfig("https://api.example.test/");
  assert.equal(config.version, 3);
  assert.equal(config.routes[0].dest, "https://api.example.test/api$1");
  assert.equal(config.routes[0].methods, undefined);
  assert.equal(config.routes[0].headers["Cache-Control"], "private, no-store");
  assert.equal(config.routes.at(-1).dest, "/index.html");
});
test("keeps the storage-node protocol off the public frontend", () => {
  const config = createVercelConfig("https://api.example.test");
  assert.equal(config.routes[1].src, "/internal(/.*)?");
  assert.equal(config.routes[1].status, 404);
});
test("rejects unencrypted, credential-bearing, and path-bearing API URLs", () => {
  for (const value of [
    "http://api.example.test",
    "https://user:secret@api.example.test",
    "https://api.example.test/api",
    "https://api.example.test?secret=x",
    "https://api.example.test/#x",
  ]) {
    assert.throws(() => createVercelConfig(value), /HTTPS/);
  }
});
test("rejects unreachable local/private service names", () => {
  for (const host of [
    "localhost",
    "127.0.0.1",
    "[::1]",
    "10.2.3.4",
    "192.168.1.3",
    "172.16.0.2",
    "169.254.169.254",
    "node1.railway.internal",
  ]) {
    assert.throws(
      () => createVercelConfig(`https://${host}`),
      /publicly reachable/,
    );
  }
});
test("rejects routing back into the frontend itself", () => {
  assert.throws(
    () => createVercelConfig("https://storixsarthak.vercel.app"),
    /proxy loop/,
  );
});
