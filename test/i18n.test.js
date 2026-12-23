import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pickLanguage, texts } from "../public/i18n.js";

const shape = (o, path = "") => Object.entries(o).flatMap(([k, v]) =>
  v && typeof v === "object" ? shape(v, `${path}${k}.`) : [`${path}${k}:${typeof v}`]).sort();

test("italiano e inglese hanno gli stessi testi, tutti compilati", () => {
  assert.deepEqual(shape(texts.en), shape(texts.it));
  assert.ok(!JSON.stringify(texts).includes('""'));
});

test("ogni testo usato esiste e ogni testo esistente è usato", () => {
  const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  const used = new Set([...app.matchAll(/\bt\.(\w+)/g)].map((m) => m[1]));
  assert.deepEqual([...used].sort(), Object.keys(texts.it).sort());
});

test("ogni codice di errore del server ha un testo", () => {
  const server = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  const codes = [...server.matchAll(/fail\(\d+, "(\w+)"\)/g)].map((m) => m[1]);
  assert.ok(codes.length > 20);
  for (const code of codes) assert.ok(texts.it.errors[code], code);
});

test("la lingua segue il dispositivo, salvo scelta manuale", () => {
  assert.equal(pickLanguage(null, ["it-IT", "en"]), "it");
  assert.equal(pickLanguage(null, ["en-GB", "it"]), "en");
  assert.equal(pickLanguage(null, ["fr-FR", "it"]), "it");
  assert.equal(pickLanguage(null, ["de"]), "en");
  assert.equal(pickLanguage("en", ["it"]), "en");
});
