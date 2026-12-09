import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { after, before, test } from "node:test";

const host = "127.0.0.1";
const port = "3187";
const baseUrl = `http://${host}:${port}`;

let server;
let startupError;

function request(path, options = {}) {
  return fetch(`${baseUrl}${path}`, {
    signal: AbortSignal.timeout(5_000),
    ...options,
  });
}

before(async () => {
  server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", host, "--port", port],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        APP_URL: baseUrl,
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
      },
    },
  );

  server.once("error", (error) => {
    startupError = error;
  });

  for (let attempt = 0; attempt < 60; attempt++) {
    if (startupError) throw startupError;

    if (server.exitCode !== null) {
      throw new Error(`Next.js terminó con código ${server.exitCode}.`);
    }

    const response = await request("/", {
      signal: AbortSignal.timeout(500),
    }).catch(() => undefined);

    if (response?.ok) {
      await response.body?.cancel();
      return;
    }

    await response?.body?.cancel();
    await delay(200);
  }

  throw new Error("Next.js no quedó disponible para las pruebas.");
}, { timeout: 45_000 });

after(() => {
  server?.kill();
});

test("la página de inicio compilada responde en español", async () => {
  const response = await request("/");

  assert.equal(response.status, 200);
  const html = await response.text();

  assert.match(html, /<html lang="es-PE"/);
  assert.match(html, /<h1[^>]*>Finanzas personales<\/h1>/);
});

test("la página de acceso ofrece inicio de sesión con Google", async () => {
  const response = await request("/acceso");

  assert.equal(response.status, 200);
  assert.match(await response.text(), /Continuar con Google/);
});

test("Mi cuenta envía al login cuando no hay sesión", async () => {
  const response = await request("/mi-cuenta", { redirect: "manual" });

  if ([303, 307, 308].includes(response.status)) {
    const location = response.headers.get("location");
    assert.ok(location, "Falta el destino de la redirección.");
    assert.equal(new URL(location, baseUrl).pathname, "/acceso");
    await response.body?.cancel();
    return;
  }

  // Next.js puede enviar la redirección dentro del HTML al renderizar por streaming.
  assert.equal(response.status, 200);
  const html = await response.text();

  assert.match(
    html,
    /NEXT_REDIRECT;[^;]+;\/acceso;|<meta\b[^>]*http-equiv="refresh"[^>]*url=\/acceso[";]/i,
  );
  assert.doesNotMatch(html, /Sesión activa/);
});

test("el retorno de Google sin código vuelve al login con un error", async () => {
  const response = await request("/auth/google/callback", { redirect: "manual" });

  assert.equal(response.status, 307);
  const location = response.headers.get("location");

  assert.ok(location, "Falta el destino de la redirección.");

  const destination = new URL(location, baseUrl);
  assert.equal(destination.pathname, "/acceso");
  assert.equal(destination.searchParams.get("estado"), "google-error");
  await response.body?.cancel();
});