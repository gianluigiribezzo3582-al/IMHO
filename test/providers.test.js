import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { search } from "../src/providers.js";

const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });

const jikan = { data: [{
  mal_id: 2, title: "Berserk", title_english: "Berserk", url: "https://myanimelist.net/manga/2/Berserk",
  authors: [{ name: "Miura, Kentarou" }], published: { from: "1989-08-25T00:00:00+00:00" },
  images: { jpg: { image_url: "https://cdn.myanimelist.net/2.jpg" } },
}] };
const anilist = { data: { Page: { media: [{
  id: 30002, idMal: 2, siteUrl: "https://anilist.co/manga/30002", startDate: { year: 1989 },
  title: { romaji: "Berserk", english: "Berserk" }, coverImage: { large: "https://s4.anilist.co/2.jpg" },
  staff: { edges: [{ role: "Story & Art", node: { name: { full: "Kentarou Miura" } } }] },
}] } } };

test("un manga è la stessa opera da AniList e dalla riserva Jikan", async () => {
  globalThis.fetch = async () => reply(anilist);
  const [a] = await search("manga", "berserk", {});
  globalThis.fetch = async (url) => (url.includes("anilist") ? reply({}, 403) : reply(jikan));
  const [b] = await search("manga", "berserk", {});
  for (const r of [a, b]) {
    assert.deepEqual([r.source, r.sourceId, r.title, r.creator, r.year], ["MyAnimeList", "2", "Berserk", "Kentarou Miura", 1989]);
  }
});

test("con TMDB_KEY i film arrivano da TMDB in italiano", async () => {
  let asked;
  globalThis.fetch = async (url) => {
    asked = url;
    return reply({ results: [{ id: 637, title: "La vita è bella", release_date: "1997-12-20", poster_path: "/x.jpg" }] });
  };
  const [film] = await search("film", "la vita è bella", { TMDB_KEY: "k" }, "it");
  assert.match(asked, /language=it-IT/);
  assert.deepEqual([film.source, film.title, film.year, film.cover],
    ["TMDB", "La vita è bella", 1997, "https://image.tmdb.org/t/p/w342/x.jpg"]);
});

test("un errore di Deezer con HTTP 200 resta un errore", async () => {
  globalThis.fetch = async () => reply({ error: { message: "Quota limit exceeded" } });
  await assert.rejects(search("album", "x", {}));
});
