// Avvia il Worker vero in locale, con un database vuoto, e lo usa via HTTP.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = 8791;
const BASE = `http://localhost:${PORT}`;
const dir = mkdtempSync(join(tmpdir(), "imho-"));
let server;

before(async () => {
  server = spawn("node", ["node_modules/wrangler/bin/wrangler.js", "dev", "--port", PORT, "--persist-to", dir], {
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" }, stdio: "ignore",
  });
  for (let i = 0; i < 120; i++) {
    if (await fetch(BASE + "/api/me").then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Il server non è partito");
});
after(() => {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
});

const key = (c) => c.repeat(64);
function client() {
  let cookie = "";
  return async (path, body, headers = {}) => {
    const res = await fetch(BASE + "/api" + path, {
      method: body ? "POST" : "GET",
      headers: { Cookie: cookie, Origin: BASE, "Content-Type": "application/json", ...headers },
      body: body && JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: res.status, set, ...(await res.json()) };
  };
}

const luca = client(), marta = client(), extra = client();
let invite, itemId, code;

test("la prima persona entra senza invito e gestisce il sito", async () => {
  assert.equal((await luca("/me")).empty, true);
  const r = await luca("/signup", { name: "Luca", key: key("a") });
  assert.equal(r.status, 200);
  assert.deepEqual(r.me, { name: "luca", owner: true });
  assert.match(r.set, /HttpOnly; SameSite=Lax/);
});

test("dopo serve l'invito", async () => {
  assert.equal((await marta("/signup", { name: "marta", key: key("b") })).status, 403);
  invite = (await luca("/people")).invite;
  const r = await marta("/signup", { name: "marta", key: key("b"), invite });
  assert.equal(r.status, 200);
  assert.equal(r.me.owner, false);
  code = r.recoveryCode;
  assert.equal((await extra("/signup", { name: "MARTA", key: key("c"), invite })).status, 409);
});

test("senza account non si vede e non si fa niente", async () => {
  for (const p of ["/feed", "/people", "/item?id=1", "/search?type=film&q=dune"]) {
    assert.equal((await extra(p)).status, 401, p);
  }
  assert.equal((await extra("/recommend", { itemId: 1 })).status, 401);
});

test("le richieste da altri siti sono rifiutate", async () => {
  const body = { manual: { type: "film", title: "X" } };
  assert.equal((await luca("/recommend", body, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await luca("/recommend", body, { "Content-Type": "text/plain" })).status, 415);
});

test("consiglio, ri-consiglio e ordine del flusso", async () => {
  const r = await luca("/recommend", { manual: { type: "fumetto", title: "Dylan Dog", creator: "Sclavi" } });
  assert.equal(r.status, 200);
  itemId = r.item.id;
  await luca("/recommend", { manual: { type: "film", title: "Dune" } });
  assert.deepEqual((await luca("/feed")).items.map((i) => i.title), ["Dune", "Dylan Dog"]);

  const again = await marta("/recommend", { itemId, via: "luca" });
  assert.deepEqual(again.item.recs.map((x) => [x.name, x.via]), [["marta", "luca"], ["luca", null]]);
  await marta("/recommend", { itemId, via: "luca" });
  const feed = await marta("/feed");
  assert.deepEqual(feed.items.map((i) => i.title), ["Dylan Dog", "Dune"]);
  assert.equal(feed.items[0].recs.length, 2);
  assert.equal((await marta("/feed?type=film")).items.length, 1);
  assert.equal((await marta("/feed?user=luca")).user.count, 2);

  await marta("/unrecommend", { itemId });
  assert.deepEqual((await luca("/feed")).items.map((i) => i.title), ["Dune", "Dylan Dog"]);
});

test("un risultato di ricerca falsificato è rifiutato", async () => {
  const data = JSON.stringify({ type: "film", source: "TMDB", sourceId: "1", title: "Falso" });
  assert.equal((await luca("/recommend", { data, sig: key("0") })).status, 400);
  assert.equal((await luca("/recommend", {})).status, 400);
});

test("paginazione senza doppioni", async () => {
  for (let i = 0; i < 26; i++) await luca("/recommend", { manual: { type: "album", title: "A" + i } });
  const one = await luca("/feed");
  const two = await luca("/feed?before=" + one.next);
  assert.equal(one.items.length, 24);
  assert.equal(two.next, null);
  assert.equal(new Set([...one.items, ...two.items].map((i) => i.id)).size, 28);
});

test("recupero password: il codice vale una volta e chiude le sessioni", async () => {
  assert.equal((await extra("/recover", { name: "marta", code: "sbagliato", key: key("d") })).status, 401);
  const r = await extra("/recover", { name: "marta", code: code.toLowerCase(), key: key("d") });
  assert.equal(r.status, 200);
  assert.equal((await marta("/feed")).status, 401);
  assert.equal((await client()("/recover", { name: "marta", code, key: key("e") })).status, 401);
  assert.equal((await marta("/login", { name: "marta", key: key("b") })).status, 401);
  assert.equal((await marta("/login", { name: "marta", key: key("d") })).status, 200);
});

test("cambio password: serve quella attuale", async () => {
  assert.equal((await marta("/password", { key: key("9"), newKey: key("f") })).status, 403);
  assert.equal((await marta("/password", { key: key("d"), newKey: key("f") })).status, 200);
  assert.equal((await extra("/feed")).status, 401);
  assert.equal((await marta("/feed")).status, 200);
});

test("solo chi gestisce può rimuovere, e il vecchio invito scade", async () => {
  assert.equal((await marta("/remove-user", { name: "luca" })).status, 403);
  assert.equal((await marta("/new-invite", {})).status, 403);
  await marta("/recommend", { itemId, via: "luca" });
  assert.equal((await luca("/remove-user", { name: "marta" })).status, 200);
  assert.equal((await marta("/feed")).status, 401);
  assert.equal((await luca("/item?id=" + itemId)).item.recs.length, 1);
  assert.equal((await marta("/signup", { name: "marta", key: key("b"), invite })).status, 403);
});

test("i tentativi di accesso sono limitati", async () => {
  const c = client();
  const codes = [];
  for (let i = 0; i < 11; i++) codes.push((await c("/login", { name: "luca", key: key("0") })).status);
  assert.deepEqual(codes, [...Array(10).fill(401), 429]);
});

test("eliminazione account", async () => {
  assert.equal((await luca("/delete-account", { key: key("0") })).status, 403);
  assert.equal((await luca("/delete-account", { key: key("a") })).status, 200);
  assert.equal((await luca("/me")).empty, true);
});

test("le pagine hanno le intestazioni di sicurezza", async () => {
  const res = await fetch(BASE + "/opera/1", { headers: { "Sec-Fetch-Mode": "navigate" } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /script-src 'self'/);
});
