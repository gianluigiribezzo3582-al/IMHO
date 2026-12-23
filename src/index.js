import { DurableObject } from "cloudflare:workers";
import { search, TYPES } from "./providers.js";
import { hmac, randomHex, recoveryCode, safeEqual, sha256 } from "./crypto.js";

const DAY = 86400_000;
const SESSION_MS = 60 * DAY;
const PAGE = 24;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};

const json = (data, init = {}) =>
  new Response(JSON.stringify(data), {
    ...init,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...init.headers,
    },
  });

export default {
  async fetch(request, env) {
    // Tutta la comunità vive in un unico Durable Object.
    return env.IMHO.get(env.IMHO.idFromName("main")).fetch(request);
  },
};

export class Imho extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        salt TEXT NOT NULL,
        pass TEXT NOT NULL,
        recovery TEXT NOT NULL,
        owner INTEGER NOT NULL DEFAULT 0,
        created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        expires INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
      CREATE TABLE IF NOT EXISTS items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL,
        source TEXT NOT NULL,
        source_id TEXT NOT NULL,
        title TEXT NOT NULL,
        creator TEXT NOT NULL,
        year INTEGER,
        cover TEXT NOT NULL,
        url TEXT NOT NULL,
        UNIQUE (type, source, source_id)
      );
      CREATE TABLE IF NOT EXISTS recs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        item_id INTEGER NOT NULL,
        via_id INTEGER,
        created INTEGER NOT NULL,
        UNIQUE (user_id, item_id)
      );
      CREATE INDEX IF NOT EXISTS recs_item ON recs (item_id, id);
      CREATE TABLE IF NOT EXISTS limits (
        key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset INTEGER NOT NULL
      );
    `);
    for (const [key, bytes] of [["secret", 32], ["invite", 8]]) {
      this.sql.exec("INSERT OR IGNORE INTO meta VALUES (?, ?)", key, randomHex(bytes));
    }
  }

  // --- utilità ---

  all(query, ...args) {
    return this.sql.exec(query, ...args).toArray();
  }
  one(query, ...args) {
    return this.all(query, ...args)[0];
  }
  meta(key) {
    return this.one("SELECT value FROM meta WHERE key = ?", key).value;
  }

  limit(key, max, windowMs) {
    const now = Date.now();
    const row = this.one("SELECT count, reset FROM limits WHERE key = ?", key);
    if (!row || row.reset < now) {
      this.sql.exec("DELETE FROM limits WHERE reset < ?", now);
      this.sql.exec("INSERT OR REPLACE INTO limits VALUES (?, 1, ?)", key, now + windowMs);
      return;
    }
    if (row.count >= max) fail(429, "Troppi tentativi. Aspetta qualche minuto e riprova.");
    this.sql.exec("UPDATE limits SET count = count + 1 WHERE key = ?", key);
  }

  // --- sessioni ---

  cookieName(url) {
    return url.protocol === "https:" ? "__Host-imho" : "imho";
  }
  cookie(url, value, maxAge) {
    const secure = url.protocol === "https:" ? "; Secure" : "";
    return `${this.cookieName(url)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
  }
  async readToken(request, url) {
    const name = this.cookieName(url) + "=";
    const raw = (request.headers.get("Cookie") || "").split("; ").find((c) => c.startsWith(name));
    return raw ? sha256(raw.slice(name.length)) : null;
  }
  userFor(token) {
    return token && this.one(
      `SELECT u.id, u.name, u.owner FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires > ?`, token, Date.now());
  }
  async startSession(url, user, extra = {}) {
    const token = randomHex(32);
    const hash = await sha256(token);
    this.sql.exec("DELETE FROM sessions WHERE expires < ?", Date.now());
    this.sql.exec("INSERT INTO sessions VALUES (?, ?, ?)", hash, user.id, Date.now() + SESSION_MS);
    return json({ me: this.publicMe(user), ...extra }, {
      headers: { "Set-Cookie": this.cookie(url, token, SESSION_MS / 1000) },
    });
  }
  publicMe(user) {
    return { name: user.name, owner: !!user.owner };
  }

  // --- password ---
  // Il browser invia una chiave già derivata (PBKDF2, 600.000 iterazioni):
  // la password non arriva mai al server, che salva solo un hash salato della chiave.

  readKey(value) {
    if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) fail(400, "Password non valida.");
    return value;
  }
  readName(value) {
    const name = String(value ?? "").trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(name)) {
      fail(400, "Il nome deve avere da 3 a 20 caratteri: lettere, numeri o _.");
    }
    return name;
  }
  async credentials(key) {
    const salt = randomHex(16);
    const code = recoveryCode();
    return {
      salt,
      pass: await sha256(salt + key),
      code,
      recovery: await sha256(code.replaceAll("-", "")),
    };
  }
  async checkPassword(user, key) {
    const hash = await sha256((user?.salt ?? "") + key);
    return !!user && safeEqual(hash, user.pass);
  }

  // --- richieste ---

  async fetch(request) {
    try {
      return await this.route(request);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, { status: err.status });
      console.error(err);
      return json({ error: "Qualcosa è andato storto. Riprova." }, { status: 500 });
    }
  }

  async route(request) {
    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname.replace(/^\/api/, "")}`;
    let body = {};
    if (request.method !== "GET") {
      // Protezione CSRF, oltre a SameSite: accetta solo richieste JSON dallo stesso sito.
      if (request.headers.get("Origin") !== url.origin) fail(403, "Richiesta non consentita.");
      if (!request.headers.get("Content-Type")?.startsWith("application/json")) fail(415, "Formato non valido.");
      const text = await request.text();
      if (text.length > 10_000) fail(413, "Richiesta troppo grande.");
      try {
        body = JSON.parse(text);
      } catch {}
      if (!body || typeof body !== "object") fail(400, "Formato non valido.");
    }
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    const token = await this.readToken(request, url);
    const me = this.userFor(token);

    switch (route) {
      case "GET /me":
        return json({
          me: me ? this.publicMe(me) : null,
          empty: !this.one("SELECT 1 FROM users LIMIT 1"),
        });
      case "POST /signup":
        return this.signup(url, body, ip);
      case "POST /login":
        return this.login(url, body, ip);
      case "POST /recover":
        return this.recover(url, body, ip);
    }

    if (!me) fail(401, "Devi accedere.");

    switch (route) {
      case "POST /logout":
        this.sql.exec("DELETE FROM sessions WHERE token = ?", token);
        return json({}, { headers: { "Set-Cookie": this.cookie(url, "", 0) } });
      case "GET /feed":
        return json(this.feed(me, url.searchParams));
      case "GET /item":
        return json(this.item(me, url.searchParams.get("id")));
      case "GET /people":
        return json(this.people(me));
      case "GET /search":
        return this.search(me, url.searchParams);
      case "POST /recommend":
        return this.recommend(me, body);
      case "POST /unrecommend":
        this.sql.exec("DELETE FROM recs WHERE user_id = ? AND item_id = ?", me.id, Number(body.itemId) || 0);
        return json({});
      case "POST /password":
        return this.changePassword(url, me, body);
      case "POST /delete-account":
        return this.deleteAccount(url, me, body);
      case "POST /remove-user":
        return this.removeUser(me, body);
      case "POST /new-invite":
        if (!me.owner) fail(403, "Solo chi ha creato IMHO può farlo.");
        this.sql.exec("UPDATE meta SET value = ? WHERE key = 'invite'", randomHex(8));
        return json({ invite: this.meta("invite") });
    }
    fail(404, "Non trovato.");
  }

  // --- account ---

  async signup(url, body, ip) {
    this.limit(`signup:${ip}`, 20, 3600_000);
    const name = this.readName(body.name);
    const c = await this.credentials(this.readKey(body.key));
    // Da qui all'INSERT non ci sono attese: due iscrizioni non possono sovrapporsi.
    const first = !this.one("SELECT 1 FROM users LIMIT 1");
    if (!first && !safeEqual(String(body.invite ?? ""), this.meta("invite"))) {
      fail(403, "Per iscriverti serve un link di invito valido. Chiedilo a chi è già dentro.");
    }
    if (this.one("SELECT 1 FROM users WHERE name = ?", name)) fail(409, "Questo nome è già preso.");
    const user = this.one(
      `INSERT INTO users (name, salt, pass, recovery, owner, created)
       VALUES (?, ?, ?, ?, ?, ?) RETURNING id, name, owner`,
      name, c.salt, c.pass, c.recovery, first ? 1 : 0, Date.now());
    return this.startSession(url, user, { recoveryCode: c.code });
  }

  async login(url, body, ip) {
    const name = this.readName(body.name);
    this.limit(`login:${ip}:${name}`, 10, 15 * 60_000);
    this.limit(`login:${ip}`, 50, 15 * 60_000);
    this.limit(`login-name:${name}`, 100, 3600_000);
    const user = this.one("SELECT * FROM users WHERE name = ?", name);
    if (!(await this.checkPassword(user, this.readKey(body.key)))) fail(401, "Nome o password sbagliati.");
    this.sql.exec("DELETE FROM limits WHERE key = ?", `login:${ip}:${name}`);
    return this.startSession(url, user);
  }

  async recover(url, body, ip) {
    this.limit(`recover:${ip}`, 10, 3600_000);
    const name = this.readName(body.name);
    // Tollera spazi, minuscole e le lettere che si confondono con 0 e 1.
    const typed = String(body.code ?? "").toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1");
    const given = await sha256(typed.replace(/[^A-Z0-9]/g, ""));
    const c = await this.credentials(this.readKey(body.key));
    const user = this.one("SELECT * FROM users WHERE name = ?", name);
    if (!user || !safeEqual(given, user.recovery)) fail(401, "Nome o codice di recupero sbagliati.");
    this.setCredentials(user.id, c);
    return this.startSession(url, user, { recoveryCode: c.code });
  }

  // Cambia le credenziali e chiude tutte le sessioni aperte.
  setCredentials(id, c) {
    this.sql.exec("UPDATE users SET salt = ?, pass = ?, recovery = ? WHERE id = ?", c.salt, c.pass, c.recovery, id);
    this.sql.exec("DELETE FROM sessions WHERE user_id = ?", id);
  }

  async requirePassword(me, key) {
    this.limit(`confirm:${me.id}`, 10, 15 * 60_000);
    const user = this.one("SELECT * FROM users WHERE id = ?", me.id);
    if (!(await this.checkPassword(user, this.readKey(key)))) fail(403, "La password attuale è sbagliata.");
  }

  async changePassword(url, me, body) {
    await this.requirePassword(me, body.key);
    const c = await this.credentials(this.readKey(body.newKey));
    this.setCredentials(me.id, c);
    return this.startSession(url, me, { recoveryCode: c.code });
  }

  eraseUser(id) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM sessions WHERE user_id = ?", id);
      this.sql.exec("DELETE FROM recs WHERE user_id = ?", id);
      this.sql.exec("UPDATE recs SET via_id = NULL WHERE via_id = ?", id);
      this.sql.exec("DELETE FROM users WHERE id = ?", id);
      // Se se ne va chi gestisce, subentra la persona iscritta da più tempo.
      if (!this.one("SELECT 1 FROM users WHERE owner = 1")) {
        this.sql.exec("UPDATE users SET owner = 1 WHERE id = (SELECT MIN(id) FROM users)");
      }
    });
  }

  async deleteAccount(url, me, body) {
    await this.requirePassword(me, body.key);
    this.eraseUser(me.id);
    return json({}, { headers: { "Set-Cookie": this.cookie(url, "", 0) } });
  }

  removeUser(me, body) {
    if (!me.owner) fail(403, "Solo chi ha creato IMHO può farlo.");
    const user = this.one("SELECT id FROM users WHERE name = ?", this.readName(body.name));
    if (!user) fail(404, "Persona non trovata.");
    if (user.id === me.id) fail(400, "Non puoi rimuovere te stesso da qui.");
    this.eraseUser(user.id);
    // Il vecchio link non deve più funzionare per chi è stato rimosso.
    this.sql.exec("UPDATE meta SET value = ? WHERE key = 'invite'", randomHex(8));
    return json({ invite: this.meta("invite") });
  }

  // --- consigli ---

  people(me) {
    return {
      invite: this.meta("invite"),
      people: this.all(
        `SELECT u.name, u.owner, COUNT(r.id) AS count FROM users u
         LEFT JOIN recs r ON r.user_id = u.id GROUP BY u.id ORDER BY MAX(r.id) DESC, u.id`),
    };
  }

  // Aggiunge a ogni opera l'elenco di chi la consiglia, dal più recente.
  present(me, item) {
    const recs = this.all(
      `SELECT u.name, v.name AS via, r.created FROM recs r
       JOIN users u ON u.id = r.user_id LEFT JOIN users v ON v.id = r.via_id
       WHERE r.item_id = ? ORDER BY r.id DESC`, item.id);
    const { id, type, source, title, creator, year, cover, url } = item;
    return {
      id, type, source, title, creator, year, cover, url, recs,
      mine: recs.some((r) => r.name === me.name),
    };
  }

  feed(me, params) {
    const type = params.get("type");
    const where = [];
    const args = [];
    const before = Number(params.get("before"));
    if (before) {
      where.push("r.id < ?");
      args.push(before);
    }
    if (type) {
      if (!TYPES.includes(type)) fail(400, "Categoria non valida.");
      where.push("i.type = ?");
      args.push(type);
    }
    let user = null;
    if (params.get("user")) {
      user = this.one(
        `SELECT id, name, (SELECT COUNT(*) FROM recs WHERE user_id = users.id) AS count
         FROM users WHERE name = ?`, params.get("user").toLowerCase());
      if (!user) fail(404, "Questa persona non è su IMHO.");
      where.push("r.user_id = ?");
      args.push(user.id);
    } else {
      // Nel flusso comune ogni opera compare una volta sola, all'ultimo consiglio ricevuto.
      where.push("NOT EXISTS (SELECT 1 FROM recs n WHERE n.item_id = r.item_id AND n.id > r.id)");
    }
    const rows = this.all(
      `SELECT i.*, r.id AS rec_id FROM recs r JOIN items i ON i.id = r.item_id
       WHERE ${where.join(" AND ")} ORDER BY r.id DESC LIMIT ${PAGE + 1}`, ...args);
    const page = rows.slice(0, PAGE);
    return {
      items: page.map((row) => this.present(me, row)),
      next: rows.length > PAGE ? page.at(-1).rec_id : null,
      user: user && { name: user.name, count: user.count },
    };
  }

  item(me, id) {
    const row = this.one("SELECT * FROM items WHERE id = ?", Number(id) || 0);
    if (!row) fail(404, "Opera non trovata.");
    return { item: this.present(me, row) };
  }

  async search(me, params) {
    const type = params.get("type");
    const query = (params.get("q") || "").trim().slice(0, 100);
    if (!TYPES.includes(type)) fail(400, "Categoria non valida.");
    if (query.length < 2) return json({ results: [] });
    this.limit(`search:${me.id}`, 60, 60_000);
    let found;
    try {
      found = await search(type, query, this.env);
    } catch (err) {
      console.error("search", type, err.message);
      fail(502, "Il catalogo non risponde. Riprova tra poco o aggiungi il titolo a mano.");
    }
    // Ogni risultato è firmato: così nessuno può registrare dati falsi al posto di quelli del catalogo.
    const secret = this.meta("secret");
    return json({
      results: await Promise.all(found.map(async (r) => {
        const data = JSON.stringify(r);
        const known = this.one(
          `SELECT i.id FROM items i JOIN recs x ON x.item_id = i.id AND x.user_id = ?
           WHERE i.type = ? AND i.source = ? AND i.source_id = ?`, me.id, r.type, r.source, r.sourceId);
        return { ...r, itemId: known?.id ?? null, mine: !!known, data, sig: await hmac(secret, data) };
      })),
    });
  }

  async recommend(me, body) {
    this.limit(`recommend:${me.id}`, 60, 3600_000);
    let itemId;
    let via = null;
    if (body.itemId) {
      itemId = this.one("SELECT id FROM items WHERE id = ?", Number(body.itemId) || 0)?.id;
      if (!itemId) fail(404, "Opera non trovata.");
      if (body.via) {
        via = this.one(
          `SELECT u.id FROM users u JOIN recs r ON r.user_id = u.id
           WHERE u.name = ? AND r.item_id = ? AND u.id != ?`, String(body.via), itemId, me.id)?.id ?? null;
      }
    } else if (body.manual) {
      itemId = this.saveItem(this.manualItem(body.manual));
    } else {
      const data = String(body.data ?? "");
      if (!safeEqual(await hmac(this.meta("secret"), data), String(body.sig ?? ""))) fail(400, "Risultato non valido.");
      itemId = this.saveItem(JSON.parse(data));
    }
    this.sql.exec(
      "INSERT OR IGNORE INTO recs (user_id, item_id, via_id, created) VALUES (?, ?, ?, ?)",
      me.id, itemId, via, Date.now());
    return json(this.item(me, itemId));
  }

  manualItem(m) {
    const clean = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
    const title = clean(m.title, 200);
    const creator = clean(m.creator, 100);
    if (!TYPES.includes(m.type)) fail(400, "Categoria non valida.");
    if (!title) fail(400, "Scrivi almeno il titolo.");
    return {
      type: m.type, source: "manuale", sourceId: `${title}|${creator}`.toLowerCase(),
      title, creator, year: null, cover: "", url: "",
    };
  }

  saveItem(i) {
    return this.one(
      `INSERT INTO items (type, source, source_id, title, creator, year, cover, url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (type, source, source_id) DO UPDATE SET cover = excluded.cover
       RETURNING id`,
      i.type, i.source, i.sourceId, i.title, i.creator, i.year, i.cover, i.url).id;
  }
}
