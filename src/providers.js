// Ricerca nei cataloghi esterni. Ogni funzione restituisce voci nello stesso formato:
// { source, sourceId, title, creator, year, cover, url }

export const TYPES = ["film", "serie", "libro", "manga", "fumetto", "album", "canzone"];

const LIMIT = 18;

async function getJSON(url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...init.headers,
      Accept: "application/json",
      "User-Agent": "IMHO/1.0 (small private social app)",
    },
    signal: AbortSignal.timeout(6000),
    cf: init.method ? undefined : { cacheEverything: true, cacheTtlByStatus: { "200-299": 86400, "300-599": 0 } },
  });
  if (!res.ok) throw new Error(`${new URL(url).hostname}: ${res.status}`);
  return res.json();
}

const q = encodeURIComponent;
const year = (v) => Number(String(v ?? "").match(/\d{4}/)?.[0]) || null;

async function tmdb(kind, query, key, lang) {
  const path = kind === "film" ? "movie" : "tv";
  const data = await getJSON(
    `https://api.themoviedb.org/3/search/${path}?language=${lang === "it" ? "it-IT" : "en-US"}&query=${q(query)}&api_key=${q(key)}`,
  );
  return data.results.map((r) => ({
    source: "TMDB",
    sourceId: String(r.id),
    title: r.title || r.name,
    creator: "",
    year: year(r.release_date || r.first_air_date),
    cover: r.poster_path ? `https://image.tmdb.org/t/p/w342${r.poster_path}` : "",
    url: `https://www.themoviedb.org/${path}/${r.id}`,
  }));
}

async function cinemeta(query) {
  const data = await getJSON(
    `https://v3-cinemeta.strem.io/catalog/movie/top/search=${q(query)}.json`,
  );
  return (data.metas || []).map((m) => ({
    source: "IMDb",
    sourceId: m.imdb_id || m.id,
    title: m.name,
    creator: "",
    year: year(m.releaseInfo),
    cover: (m.poster || "").replace("/poster/small/", "/poster/medium/"),
    url: `https://www.imdb.com/title/${m.imdb_id || m.id}/`,
  }));
}

async function tvmaze(query) {
  const data = await getJSON(`https://api.tvmaze.com/search/shows?q=${q(query)}`);
  return data.map(({ show }) => ({
    source: "TVmaze",
    sourceId: String(show.id),
    title: show.name,
    creator: show.network?.name || show.webChannel?.name || "",
    year: year(show.premiered),
    cover: show.image?.medium || "",
    url: show.url,
  }));
}

async function jikan(query) {
  const data = await getJSON(
    `https://api.jikan.moe/v4/manga?sfw=true&limit=${LIMIT}&q=${q(query)}`,
  );
  return data.data.map((m) => ({
    source: "MyAnimeList",
    sourceId: String(m.mal_id),
    title: m.title_english || m.title,
    // MyAnimeList scrive "Miura, Kentarou"
    creator: (m.authors || []).slice(0, 2).map((a) => a.name.split(", ").reverse().join(" ")).join(", "),
    year: year(m.published?.from),
    cover: m.images?.jpg?.image_url || "",
    url: m.url,
  }));
}

// Fonte principale dei manga; Jikan è la riserva. Usa lo stesso codice di MyAnimeList,
// così un manga resta la stessa opera qualunque sia la fonte.
async function anilist(query) {
  const { data } = await getJSON("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query: `query ($q: String, $n: Int) { Page(perPage: $n) {
        media(search: $q, type: MANGA, format_not: NOVEL, isAdult: false) {
          id idMal siteUrl startDate { year } title { romaji english } coverImage { large }
          staff(sort: RELEVANCE, perPage: 4) { edges { role node { name { full } } } }
        } } }`,
      variables: { q: query, n: LIMIT },
    }),
  });
  return data.Page.media.map((m) => ({
    source: m.idMal ? "MyAnimeList" : "AniList",
    sourceId: String(m.idMal || m.id),
    title: m.title.english || m.title.romaji,
    creator: m.staff.edges.filter((e) => /^(story|art|original)/i.test(e.role))
      .slice(0, 2).map((e) => e.node.name.full).join(", "),
    year: year(m.startDate?.year),
    cover: m.coverImage?.large || "",
    url: m.idMal ? `https://myanimelist.net/manga/${m.idMal}` : m.siteUrl,
  }));
}

async function openLibrary(query, comics, lang) {
  const search = comics ? `${query} subject:comics` : query;
  const data = await getJSON(
    `https://openlibrary.org/search.json?lang=${lang}&limit=${LIMIT}` +
      `&fields=key,title,author_name,first_publish_year,cover_i&q=${q(search)}`,
  );
  return data.docs.map((d) => ({
    source: "Open Library",
    sourceId: d.key,
    title: d.title,
    creator: (d.author_name || []).slice(0, 2).join(", "),
    year: year(d.first_publish_year),
    cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : "",
    url: `https://openlibrary.org${d.key}`,
  }));
}

async function deezer(kind, query) {
  const data = await getJSON(`https://api.deezer.com/search/${kind}?limit=${LIMIT}&q=${q(query)}`);
  // Deezer segnala gli errori con HTTP 200.
  if (data.error) throw new Error(`deezer: ${data.error.message}`);
  return data.data.map((d) => ({
    source: "Deezer",
    sourceId: String(d.id),
    title: d.title,
    creator: d.artist?.name || "",
    year: null,
    cover: (kind === "album" ? d.cover_medium : d.album?.cover_medium) || "",
    url: `https://www.deezer.com/${kind}/${d.id}`,
  }));
}

export async function search(type, query, env, lang = "it") {
  const run = {
    film: () => (env.TMDB_KEY ? tmdb("film", query, env.TMDB_KEY, lang) : cinemeta(query)),
    serie: () => (env.TMDB_KEY ? tmdb("serie", query, env.TMDB_KEY, lang) : tvmaze(query)),
    libro: () => openLibrary(query, false, lang),
    manga: () => anilist(query).catch(() => jikan(query)),
    fumetto: () => openLibrary(query, true, lang),
    album: () => deezer("album", query),
    canzone: () => deezer("track", query),
  }[type];
  const seen = new Set();
  return (await run())
    .filter((r) => r.title && r.sourceId && !seen.has(r.sourceId) && seen.add(r.sourceId))
    .slice(0, LIMIT)
    .map((r) => ({
      ...r,
      type,
      title: r.title.slice(0, 300),
      creator: r.creator.slice(0, 200),
      // Solo copertine in https, altrimenti il browser le blocca.
      cover: r.cover.replace(/^http:/, "https:"),
    }));
}
