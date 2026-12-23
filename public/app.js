const TYPES = {
  film: { one: "Film", many: "Film", did: "Ho appena visto", hint: "il titolo del film" },
  serie: { one: "Serie TV", many: "Serie TV", did: "Ho appena finito", hint: "il titolo della serie" },
  libro: { one: "Libro", many: "Libri", did: "Ho appena letto", hint: "titolo o autore del libro" },
  manga: { one: "Manga", many: "Manga", did: "Ho appena letto", hint: "il titolo del manga" },
  fumetto: { one: "Fumetto", many: "Fumetti", did: "Ho appena letto", hint: "il titolo del fumetto" },
  album: { one: "Album", many: "Album", did: "Ho appena ascoltato", hint: "titolo o artista dell’album" },
  canzone: { one: "Canzone", many: "Canzoni", did: "Ho appena ascoltato", hint: "titolo o artista della canzone" },
};

const top_ = document.getElementById("top");
const main = document.getElementById("main");
const toastBox = document.getElementById("toast");
let me = null;
let empty = false;

// --- utilità ---

// Crea elementi senza mai interpretare testo come HTML.
function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

function repeatIcon() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", "M3 11V6h12M12 3l3 3-3 3M17 9v5H5M8 17l-3-3 3-3");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "2");
  svg.append(path);
  return svg;
}

async function api(path, body) {
  let res;
  try {
    res = await fetch("/api" + path, body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Sei offline? Non riesco a raggiungere IMHO.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  if (res.status === 401 && me) {
    me = null;
    go("/");
  }
  throw Object.assign(new Error(data.error || "Qualcosa è andato storto. Riprova."), { status: res.status });
}

// La password resta nel browser: al server arriva solo questa chiave derivata.
async function deriveKey(name, password) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", enc.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600_000, salt: enc.encode("imho:v1:" + name.trim().toLowerCase()) },
    base, 256,
  );
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

let toastTimer;
function toast(text) {
  toastBox.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastBox.textContent = ""), 3500);
}

async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    prompt("Copia da qui:", text);
  }
}

function ago(ms) {
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return "adesso";
  const f = new Intl.RelativeTimeFormat("it", { numeric: "auto" });
  if (min < 60) return f.format(-min, "minute");
  if (min < 1440) return f.format(-Math.round(min / 60), "hour");
  if (min < 43200) return f.format(-Math.round(min / 1440), "day");
  return new Date(ms).toLocaleDateString("it", { day: "numeric", month: "short", year: "numeric" });
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const person = (name) => h("a", { href: "/@" + name }, name);

// Modulo con gestione di attesa ed errori.
function form(fields, submitLabel, onsubmit) {
  const error = h("p", { class: "error", role: "alert", hidden: true });
  const button = h("button", { class: "button" }, submitLabel);
  return h("form", {
    class: "fields",
    async onsubmit(e) {
      e.preventDefault();
      error.hidden = true;
      button.disabled = true;
      try {
        await onsubmit(Object.fromEntries(new FormData(e.target)), e.target);
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      }
      button.disabled = false;
    },
  }, fields, error, button);
}

const field = (label, name, props, hint) =>
  h("label", null, label, h("input", { name, required: true, ...props }), hint && h("small", null, hint));
const nameField = () => field("Nome", "name", {
  autocomplete: "username", autocapitalize: "none", spellcheck: "false", minlength: 3, maxlength: 20, pattern: "[A-Za-z0-9_]{3,20}",
  title: "Da 3 a 20 caratteri: lettere, numeri o _",
});
const newPassword = (label = "Password", name = "password") =>
  field(label, name, { type: "password", autocomplete: "new-password", minlength: 10 }, "Almeno 10 caratteri.");
const oldPassword = (label = "Password") =>
  field(label, "current", { type: "password", autocomplete: "current-password" });

// --- pezzi ---

function cover(item) {
  const square = item.type === "album" || item.type === "canzone";
  const blank = () => h("div", { class: "blank" + (square ? " square" : ""), "aria-hidden": "true" }, item.title);
  const box = h("div", { class: "cover" });
  if (item.cover) {
    box.append(h("img", {
      src: item.cover, alt: "", loading: "lazy", referrerpolicy: "no-referrer",
      onerror: () => box.replaceChildren(blank()),
    }));
  } else box.append(blank());
  return box;
}

function details(item) {
  return h("p", { class: "meta" }, [TYPES[item.type].one, item.creator, item.year].filter(Boolean).join(", "));
}

// "Marta, da Luca" oppure "Marta e altri 2"
function who(item, name) {
  const rec = item.recs.find((r) => r.name === name) || item.recs[0];
  if (!rec) return h("p", { class: "who muted" }, "Nessuno lo consiglia più");
  const others = item.recs.length - 1;
  return h("p", { class: "who" },
    person(rec.name),
    rec.via && [" via ", person(rec.via)],
    others > 0 && ` e ${others === 1 ? "un’altra persona" : `altre ${others} persone`}`,
    h("span", { class: "muted" }, ", ", ago(rec.created)),
  );
}

// Pulsante consiglia / non consigliare più. `state` è { mine, itemId }.
function recButton(state, idle, send, onchange) {
  const label = h("span");
  const button = h("button", { class: "rec", type: "button" }, repeatIcon(), label);
  const draw = () => {
    button.setAttribute("aria-pressed", String(state.mine));
    label.textContent = state.mine ? "Lo consigli" : idle;
    button.title = state.mine ? "Premi per togliere il consiglio" : "";
  };
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      if (state.mine) {
        await api("/unrecommend", { itemId: state.itemId });
        state.mine = false;
        toast("Consiglio tolto.");
        onchange?.(null);
      } else {
        const { item } = await api("/recommend", send());
        state.mine = true;
        state.itemId = item.id;
        toast("Consigliato!");
        onchange?.(item);
      }
      draw();
    } catch (err) {
      toast(err.message);
    }
    button.disabled = false;
  });
  draw();
  return button;
}

function repeatButton(item, from, onchange) {
  const via = from || item.recs.find((r) => r.name !== me.name)?.name;
  return recButton({ mine: item.mine, itemId: item.id }, item.recs.length ? "Consiglio anch’io" : "Consiglia",
    () => ({ itemId: item.id, via }), onchange);
}

function card(item, profile) {
  return h("li", { class: "card" },
    h("a", { href: "/opera/" + item.id }, cover(item), h("h2", null, item.title)),
    details(item),
    who(item, profile),
    repeatButton(item, profile !== me.name ? profile : null),
  );
}

function typeTabs(current, all, onpick) {
  const entries = [...(all ? [["", "Tutto"]] : []), ...Object.entries(TYPES).map(([k, t]) => [k, t.many])];
  const bar = h("div", { class: "types", role: "group", "aria-label": "Categoria" });
  for (const [key, label] of entries) {
    bar.append(h("button", {
      type: "button",
      "aria-pressed": String(key === current),
      onclick(e) {
        for (const b of bar.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
        onpick(key);
      },
    }, label));
  }
  return bar;
}

// Scaffale con filtro per categoria e caricamento a pagine.
function shelf(user, first, whenEmpty) {
  const list = h("ul", { class: "shelf" });
  const note = h("div");
  const more = h("button", { class: "more link", type: "button", hidden: true }, "Mostra altri");
  let type = "";
  let next = null;
  let turn = 0;
  const show = (data, append) => {
    const cards = data.items.map((i) => card(i, user));
    if (append) list.append(...cards);
    else list.replaceChildren(...cards);
    note.replaceChildren(...(list.children.length ? [] : [whenEmpty(type)]));
    next = data.next;
    more.hidden = !next;
  };
  const load = async (append) => {
    const mine = ++turn;
    const params = new URLSearchParams();
    if (type) params.set("type", type);
    if (user) params.set("user", user);
    if (append) params.set("before", next);
    more.disabled = true;
    try {
      const data = await api("/feed?" + params);
      if (mine === turn) show(data, append);
    } catch (err) {
      toast(err.message);
    }
    more.disabled = false;
  };
  more.addEventListener("click", () => load(true));
  show(first, false);
  return [typeTabs("", true, (t) => { type = t; load(false); }), list, note, more];
}

// --- pagine ---

function gate(params) {
  const invite = params.get("invito") || "";
  const panel = h("div");
  const enter = (res) => {
    me = res.me;
    empty = false;
    if (res.recoveryCode) return showRecovery(res.recoveryCode);
    if (location.pathname === "/entra") history.replaceState(null, "", "/");
    render();
  };
  const views = {
    signup: () => [
      h("h2", null, empty ? "Crea il primo account" : "Crea il tuo account"),
      form([nameField(), newPassword()], "Entra", async (f) =>
        enter(await api("/signup", { name: f.name, key: await deriveKey(f.name, f.password), invite }))),
      h("div", { class: "swap" }, !empty && link("Ho già un account", "login")),
    ],
    login: () => [
      h("h2", null, "Accedi"),
      form([nameField(), oldPassword()], "Entra", async (f) =>
        enter(await api("/login", { name: f.name, key: await deriveKey(f.name, f.current) }))),
      h("div", { class: "swap" },
        link("Password dimenticata", "recover"),
        invite ? link("Crea un account", "signup") : h("p", { class: "muted" }, "Per iscriverti chiedi un link di invito a chi è già dentro."),
      ),
    ],
    recover: () => [
      h("h2", null, "Scegli una nuova password"),
      form([
        nameField(),
        field("Codice di recupero", "code", { autocomplete: "off", spellcheck: "false" }, "Quello che hai salvato dopo l’iscrizione."),
        newPassword("Nuova password"),
      ], "Cambia password", async (f) =>
        enter(await api("/recover", { name: f.name, code: f.code, key: await deriveKey(f.name, f.password) }))),
      h("div", { class: "swap" }, link("Torna indietro", "login")),
    ],
  };
  const open = (view) => panel.replaceChildren(...views[view]());
  const link = (label, view) => h("button", { class: "link", type: "button", onclick: () => open(view) }, label);
  open(empty || invite ? "signup" : "login");
  return h("div", { class: "gate" },
    h("div", null,
      h("h1", null, "IMHO"),
      h("p", { class: "motto" }, "In my own honest opinion: film, serie, libri, manga, fumetti e musica consigliati dai tuoi amici. Niente voti, niente recensioni."),
    ),
    panel,
  );
}

function showRecovery(code) {
  drawTop();
  main.replaceChildren(h("div", { class: "narrow" },
    h("h1", { class: "page-title" }, "Salva questo codice"),
    h("p", null, "Se dimentichi la password è l’unico modo per rientrare. Non lo mostreremo più."),
    h("div", { class: "code" }, code),
    h("div", { class: "row" },
      h("button", { class: "button", type: "button", onclick: () => go("/") }, "L’ho salvato"),
      h("button", { class: "link", type: "button", onclick: () => copy(code, "Codice copiato.") }, "Copia il codice"),
    ),
  ));
  scrollTo(0, 0);
}

async function feedPage() {
  const data = await api("/feed");
  return [
    h("h1", { hidden: true }, "Consigliati di recente"),
    ...shelf(null, data, (type) => h("div", { class: "empty" },
      h("h1", null, type ? "Qui non c’è ancora niente" : "Lo scaffale è vuoto"),
      h("p", null, "Metti la prima cosa che ti è piaciuta."),
      h("a", { class: "button", href: "/consiglia" + (type ? "?tipo=" + type : "") }, "Consiglia"),
    )),
  ];
}

async function profilePage(name) {
  const data = await api("/feed?user=" + encodeURIComponent(name));
  const mine = data.user.name === me.name;
  return [
    h("h1", { class: "page-title" }, data.user.name),
    h("p", { class: "muted" }, plural(data.user.count, "consiglio", "consigli"),
      mine && [". ", h("a", { class: "link", href: "/account" }, "Il tuo account")]),
    ...shelf(data.user.name, data, () => h("p", { class: "muted" },
      mine ? "Qui non hai ancora consigliato niente." : `Qui ${data.user.name} non ha ancora consigliato niente.`)),
  ];
}

async function itemPage(id) {
  const box = h("div");
  const draw = (item) => box.replaceChildren(h("article", { class: "work" },
    cover(item),
    h("div", null,
      details(item),
      h("h1", null, item.title),
      repeatButton(item, null, () => api("/item?id=" + id).then((d) => draw(d.item)).catch(() => {})),
      item.recs.length > 0 && [
        h("h2", null, "Consigliato da"),
        h("ul", null, item.recs.map((r) => h("li", { class: "who" },
          person(r.name), r.via && [" via ", person(r.via)], h("span", { class: "muted" }, ", ", ago(r.created))))),
      ],
      item.url && h("a", { class: "link", href: item.url, target: "_blank", rel: "noopener noreferrer" }, "Scheda su " + item.source),
    ),
  ));
  draw((await api("/item?id=" + encodeURIComponent(id))).item);
  return [box];
}

function recommendPage(params) {
  let type = params.get("tipo") in TYPES ? params.get("tipo") : "film";
  let timer;
  let turn = 0;
  const title = h("h1", { class: "ask" });
  const input = h("input", { class: "big-input", type: "search", autocomplete: "off", enterkeyhint: "search", maxlength: 100 });
  const status = h("p", { class: "status", role: "status" });
  const list = h("ul", { class: "shelf" });
  const manual = h("div", { class: "manual", hidden: true });

  const run = async () => {
    clearTimeout(timer);
    const mine = ++turn;
    const text = input.value.trim();
    list.replaceChildren();
    manual.hidden = true;
    status.textContent = "";
    if (text.length < 2) return;
    status.textContent = "Cerco…";
    try {
      const { results } = await api(`/search?type=${type}&q=${encodeURIComponent(text)}`);
      if (mine !== turn) return;
      status.textContent = results.length ? "" : `Nessun risultato per “${text}”.`;
      list.replaceChildren(...results.map((r) => h("li", { class: "card" },
        cover(r), h("h2", null, r.title), details(r),
        recButton({ mine: r.mine, itemId: r.itemId }, "Consiglia", () => ({ data: r.data, sig: r.sig })))));
    } catch (err) {
      if (mine !== turn) return;
      status.textContent = err.message;
    }
    drawManual(text);
  };

  const drawManual = (text) => {
    manual.hidden = false;
    const open = h("button", { class: "link", type: "button", onclick: () => {
      const f = form([
        field("Titolo", "title", { value: text, maxlength: 200 }),
        field("Di chi è", "creator", { required: false, maxlength: 100 }, "Autore, regista o artista. Facoltativo."),
      ], "Consiglia", async (v) => {
        const { item } = await api("/recommend", { manual: { type, ...v } });
        toast("Consigliato!");
        go("/opera/" + item.id);
      });
      manual.replaceChildren(f);
      f.querySelector("input").focus();
    } }, "Non lo trovi? Aggiungilo a mano");
    manual.replaceChildren(open);
  };

  const pick = (t) => {
    type = t;
    title.textContent = TYPES[t].did;
    input.placeholder = TYPES[t].hint;
    input.setAttribute("aria-label", TYPES[t].hint);
    history.replaceState(null, "", "/consiglia?tipo=" + t);
    run();
    input.focus();
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(run, 450);
  });
  input.addEventListener("keydown", (e) => e.key === "Enter" && run());
  const tabs = typeTabs(type, false, pick);
  setTimeout(() => pick(type));
  return [title, tabs, input, status, list, manual];
}

async function peoplePage() {
  const data = await api("/people");
  const inviteUrl = () => `${location.origin}/entra?invito=${data.invite}`;
  const guard = (fn) => () => fn().catch((err) => toast(err.message));
  return [h("div", { class: "narrow" },
    h("h1", { class: "page-title" }, "Persone"),
    h("p", { class: "muted" }, "Qui si entra solo con un invito. Il link vale per tutti: mandalo solo a chi vuoi dentro."),
    h("div", { class: "row" },
      h("button", { class: "button", type: "button", onclick: () => copy(inviteUrl(), "Link di invito copiato.") }, "Copia il link di invito"),
      me.owner && h("button", { class: "link", type: "button", onclick: guard(async () => {
        if (!confirm("Il link attuale smetterà di funzionare. Ne creo uno nuovo?")) return;
        data.invite = (await api("/new-invite", {})).invite;
        toast("Nuovo link pronto da copiare.");
      }) }, "Cambia link"),
    ),
    h("ul", { class: "people" }, data.people.map((p) => {
      const row = h("li", null, person(p.name),
        h("span", { class: "muted" }, plural(p.count, "consiglio", "consigli")),
        me.owner && p.name !== me.name && h("button", { class: "link", type: "button", onclick: guard(async () => {
          if (!confirm(`Rimuovo ${p.name} e tutti i suoi consigli? Non si può annullare.`)) return;
          data.invite = (await api("/remove-user", { name: p.name })).invite;
          row.remove();
          toast(`${p.name} non è più su IMHO. Il link di invito è cambiato.`);
        }) }, "Rimuovi"));
      return row;
    })),
  )];
}

function accountPage() {
  return [h("div", { class: "narrow" },
    h("h1", { class: "page-title" }, "Il tuo account"),
    h("p", { class: "muted" }, "Il tuo nome è ", me.name, "."),
    h("button", { class: "button", type: "button", onclick: async () => {
      try {
        await api("/logout", {});
        me = null;
        go("/");
      } catch (err) {
        toast(err.message);
      }
    } }, "Esci"),
    h("section", null,
      h("h2", null, "Cambia password"),
      h("p", null, "Usciremo da tutti gli altri dispositivi e riceverai un nuovo codice di recupero."),
      form([oldPassword("Password attuale"), newPassword("Nuova password")], "Cambia password", async (f) => {
        const [key, newKey] = await Promise.all([deriveKey(me.name, f.current), deriveKey(me.name, f.password)]);
        showRecovery((await api("/password", { key, newKey })).recoveryCode);
      }),
    ),
    h("section", null,
      h("h2", null, "Elimina account"),
      h("p", null, "Cancella per sempre il tuo account e tutti i tuoi consigli."),
      form([oldPassword()], "Elimina account", async (f) => {
        const key = await deriveKey(me.name, f.current);
        if (!confirm("Elimino il tuo account e tutti i tuoi consigli? Non si può annullare.")) return;
        await api("/delete-account", { key });
        me = null;
        await boot();
      }),
    ),
  )];
}

// --- navigazione ---

function drawTop() {
  const at = (path) => (location.pathname === path ? "page" : null);
  if (!me) return top_.replaceChildren();
  top_.replaceChildren(
    h("a", { class: "logo", href: "/", "aria-label": "IMHO, pagina iniziale" }, "IMHO"),
    h("nav", { "aria-label": "Principale" },
      h("a", { href: "/persone", "aria-current": at("/persone") }, "Persone"),
      h("a", { href: "/@" + me.name, "aria-current": at("/@" + me.name) }, me.name)),
    h("a", { class: "button", href: "/consiglia" }, "Consiglia"),
  );
}

let renderTurn = 0;
async function render() {
  const mine = ++renderTurn;
  const { pathname, search } = location;
  const params = new URLSearchParams(search);
  drawTop();
  if (!me) return main.replaceChildren(gate(params));
  let page;
  let title = "";
  try {
    let m;
    if (pathname === "/consiglia") page = recommendPage(params), title = "Consiglia";
    else if (pathname === "/persone") page = await peoplePage(), title = "Persone";
    else if (pathname === "/account") page = accountPage(), title = "Account";
    else if ((m = pathname.match(/^\/@(\w+)$/))) page = await profilePage(m[1]), title = m[1];
    else if ((m = pathname.match(/^\/opera\/(\d+)$/))) page = await itemPage(m[1]);
    else page = await feedPage();
  } catch (err) {
    if (!me) return;
    page = [h("div", { class: "empty" },
      h("h1", null, err.status === 404 ? "Non c’è" : "Non ci siamo"),
      h("p", null, err.message),
      h("a", { class: "button", href: "/" }, "Torna allo scaffale"))];
  }
  if (mine !== renderTurn) return;
  document.title = title ? `${title} · IMHO` : "IMHO";
  main.replaceChildren(...page);
}

async function go(path) {
  history.pushState(null, "", path);
  await render();
  scrollTo(0, 0);
  if (!main.contains(document.activeElement)) main.focus({ preventScroll: true });
}

document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href^='/']");
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(a.getAttribute("href"));
});
addEventListener("popstate", render);

async function boot() {
  try {
    ({ me, empty } = await api("/me"));
    await render();
  } catch (err) {
    main.replaceChildren(h("div", { class: "empty" }, h("h1", null, "Non ci siamo"), h("p", null, err.message),
      h("button", { class: "button", type: "button", onclick: boot }, "Riprova")));
  }
}
boot();
