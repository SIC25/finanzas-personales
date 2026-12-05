import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";

test("la página de inicio compilada responde en español", { timeout: 30_000 }, async (t) => {
  const host = "127.0.0.1";
  const port = "3187";
  const server = spawn(process.execPath, [
    "node_modules/next/dist/bin/next", "start", "--hostname", host, "--port", port,
  ], { stdio: "inherit" });
  t.after(() => server.kill());

  let response;
  for (let attempt = 0; attempt < 100; attempt++) {
    response = await fetch(`http://${host}:${port}`, {
      signal: AbortSignal.timeout(1_000),
    }).catch(() => undefined);
    if (response || server.exitCode !== null) break;
    await delay(100);
  }

  assert.equal(response?.status, 200);
  const html = await response.text();
  assert.match(html, /<html lang="es-PE"/);
  assert.match(html, /<h1[^>]*>Finanzas personales<\/h1>/);
});
