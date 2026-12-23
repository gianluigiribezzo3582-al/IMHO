import { currentLanguage, saveLanguage, texts } from "/i18n.js";

const lang = currentLanguage();
const t = texts[lang];
const TYPES = t.types;
document.documentElement.lang = lang;
document.querySelector("meta[name=description]").content = t.description;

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
    throw new Error(t.errors.offline);
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  if (res.status === 401 && me) {
    me = null;
    go("/");
  }
  throw Object.assign(new Error(t.errors[data.error] || t.errors.generic), { status: res.status });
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
    prompt(t.copyFrom, text);
  }
}

function ago(ms) {
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return t.now;
  const f = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  if (min < 60) return f.format(-min, "minute");
  if (min < 1440) return f.format(-Math.round(min / 60), "hour");
  if (min < 43200) return f.format(-Math.round(min / 1440), "day");
  return new Date(ms).toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric" });
}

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
const nameField = () => field(t.name, "name", {
  autocomplete: "username", autocapitalize: "none", spellcheck: "false", minlength: 3, maxlength: 20, pattern: "[A-Za-z0-9_]{3,20}",
  title: t.nameRule,
});
const newPassword = (label = t.password, name = "password") =>
  field(label, name, { type: "password", autocomplete: "new-password", minlength: 10 }, t.passwordRule);
const oldPassword = (label = t.password) =>
  field(label, "current", { type: "password", autocomplete: "current-password" });

// --- pezzi ---

function languageButton() {
  const other = lang === "it" ? "en" : "it";
  return h("button", { class: "link", type: "button", lang: other, onclick() {
    saveLanguage(other);
    location.reload();
  } }, t.otherLanguage);
}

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

// "marta via luca e altre 2 persone, ieri"
function who(item, name) {
  const rec = item.recs.find((r) => r.name === name) || item.recs[0];
  if (!rec) return h("p", { class: "who muted" }, t.nobody);
  const others = item.recs.length - 1;
  return h("p", { class: "who" },
    person(rec.name),
    rec.via && [" via ", person(rec.via)],
    others > 0 && t.others(others),
    h("span", { class: "muted" }, ", ", ago(rec.created)),
  );
}

// Pulsante consiglia / non consigliare più. `state` è { mine, itemId }.
function recButton(state, idle, send, onchange) {
  const label = h("span");
  const button = h("button", { class: "rec", type: "button" }, repeatIcon(), label);
  const draw = () => {
    button.setAttribute("aria-pressed", String(state.mine));
    label.textContent = state.mine ? t.recommended : idle;
    button.title = state.mine ? t.undoHint : "";
  };
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      if (state.mine) {
        await api("/unrecommend", { itemId: state.itemId });
        state.mine = false;
        toast(t.toastUndone);
        onchange?.(null);
      } else {
        const { item } = await api("/recommend", send());
        state.mine = true;
        state.itemId = item.id;
        toast(t.toastDone);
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
  return recButton({ mine: item.mine, itemId: item.id }, item.recs.length ? t.recommendToo : t.recommend,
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
  const entries = [...(all ? [["", t.all]] : []), ...Object.entries(TYPES).map(([k, v]) => [k, v.many])];
  const bar = h("div", { class: "types", role: "group", "aria-label": t.category });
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
  const more = h("button", { class: "more link", type: "button", hidden: true }, t.more);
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
  return [typeTabs("", true, (key) => { type = key; load(false); }), list, note, more];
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
      h("h2", null, empty ? t.signupFirst : t.signup),
      form([nameField(), newPassword()], t.createAccount, async (f) =>
        enter(await api("/signup", { name: f.name, key: await deriveKey(f.name, f.password), invite }))),
      h("div", { class: "swap" }, !empty && link(t.haveAccount, "login")),
    ],
    login: () => [
      h("h2", null, t.login),
      form([nameField(), oldPassword()], t.login, async (f) =>
        enter(await api("/login", { name: f.name, key: await deriveKey(f.name, f.current) }))),
      h("div", { class: "swap" },
        link(t.forgot, "recover"),
        invite ? link(t.createAccount, "signup") : h("p", { class: "muted" }, t.needInvite),
      ),
    ],
    recover: () => [
      h("h2", null, t.recover),
      form([
        nameField(),
        field(t.recoveryCode, "code", { autocomplete: "off", spellcheck: "false" }, t.recoveryHint),
        newPassword(t.newPassword),
      ], t.changePassword, async (f) =>
        enter(await api("/recover", { name: f.name, code: f.code, key: await deriveKey(f.name, f.password) }))),
      h("div", { class: "swap" }, link(t.back, "login")),
    ],
  };
  const open = (view) => panel.replaceChildren(...views[view]());
  const link = (label, view) => h("button", { class: "link", type: "button", onclick: () => open(view) }, label);
  open(empty || invite ? "signup" : "login");
  return h("div", { class: "gate" },
    h("div", null,
      h("h1", null, "IMHO"),
      h("p", { class: "motto" }, t.motto),
      languageButton(),
    ),
    panel,
  );
}

function showRecovery(code) {
  drawTop();
  main.replaceChildren(h("div", { class: "narrow" },
    h("h1", { class: "page-title" }, t.saveCode),
    h("p", null, t.saveCodeWhy),
    h("div", { class: "code" }, code),
    h("div", { class: "row" },
      h("button", { class: "button", type: "button", onclick: () => go("/") }, t.saved),
      h("button", { class: "link", type: "button", onclick: () => copy(code, t.codeCopied) }, t.copyCode),
    ),
  ));
  scrollTo(0, 0);
}

async function feedPage() {
  const data = await api("/feed");
  return [
    h("h1", { hidden: true }, t.feedTitle),
    ...shelf(null, data, (type) => h("div", { class: "empty" },
      h("h1", null, type ? t.emptyType : t.emptyShelf),
      h("p", null, t.emptyHint),
      h("a", { class: "button", href: "/consiglia" + (type ? "?tipo=" + type : "") }, t.recommend),
    )),
  ];
}

async function profilePage(name) {
  const data = await api("/feed?user=" + encodeURIComponent(name));
  const mine = data.user.name === me.name;
  return [
    h("h1", { class: "page-title" }, data.user.name),
    h("p", { class: "muted" }, t.count(data.user.count),
      mine && [". ", h("a", { class: "link", href: "/account" }, t.account)]),
    ...shelf(data.user.name, data, () => h("p", { class: "muted" },
      mine ? t.emptyMine : t.emptyTheirs(data.user.name))),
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
        h("h2", null, t.recommendedBy),
        h("ul", null, item.recs.map((r) => h("li", { class: "who" },
          person(r.name), r.via && [" via ", person(r.via)], h("span", { class: "muted" }, ", ", ago(r.created))))),
      ],
      item.url && h("a", { class: "link", href: item.url, target: "_blank", rel: "noopener noreferrer" }, t.seeOn(item.source)),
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
    status.textContent = t.searching;
    try {
      const { results } = await api(`/search?lang=${lang}&type=${type}&q=${encodeURIComponent(text)}`);
      if (mine !== turn) return;
      status.textContent = results.length ? "" : t.noResults(text);
      list.replaceChildren(...results.map((r) => h("li", { class: "card" },
        cover(r), h("h2", null, r.title), details(r),
        recButton({ mine: r.mine, itemId: r.itemId }, t.recommend, () => ({ data: r.data, sig: r.sig })))));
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
        field(t.title, "title", { value: text, maxlength: 200 }),
        field(t.creator, "creator", { required: false, maxlength: 100 }, t.creatorHint),
      ], t.recommend, async (v) => {
        const { item } = await api("/recommend", { manual: { type, ...v } });
        toast(t.toastDone);
        go("/opera/" + item.id);
      });
      manual.replaceChildren(f);
      f.querySelector("input").focus();
    } }, t.addByHand);
    manual.replaceChildren(open);
  };

  const pick = (key) => {
    type = key;
    title.textContent = TYPES[key].did;
    input.placeholder = TYPES[key].hint;
    input.setAttribute("aria-label", TYPES[key].hint);
    history.replaceState(null, "", "/consiglia?tipo=" + key);
    run();
    input.focus();
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(run, 450);
  });
  input.addEventListener("keydown", (e) => e.key === "Enter" && run());
  const tabs = typeTabs(type, false, pick);
  setTimeout(() => {
    pick(type);
    // Su telefono la categoria scelta può essere fuori dallo schermo.
    tabs.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "center" });
  });
  return [title, tabs, input, status, list, manual];
}

async function peoplePage() {
  const data = await api("/people");
  const inviteUrl = () => `${location.origin}/entra?invito=${data.invite}`;
  const guard = (fn) => () => fn().catch((err) => toast(err.message));
  return [h("div", { class: "narrow" },
    h("h1", { class: "page-title" }, t.people),
    h("p", { class: "muted" }, t.inviteWhy),
    h("div", { class: "row" },
      h("button", { class: "button", type: "button", onclick: () => copy(inviteUrl(), t.inviteCopied) }, t.copyInvite),
      me.owner && h("button", { class: "link", type: "button", onclick: guard(async () => {
        if (!confirm(t.newInviteConfirm)) return;
        data.invite = (await api("/new-invite", {})).invite;
        toast(t.newInviteDone);
      }) }, t.newInvite),
    ),
    h("ul", { class: "people" }, data.people.map((p) => {
      const row = h("li", null, person(p.name),
        h("span", { class: "muted" }, t.count(p.count)),
        me.owner && p.name !== me.name && h("button", { class: "link", type: "button", onclick: guard(async () => {
          if (!confirm(t.removeConfirm(p.name))) return;
          data.invite = (await api("/remove-user", { name: p.name })).invite;
          row.remove();
          toast(t.removed(p.name));
        }) }, t.remove));
      return row;
    })),
  )];
}

function accountPage() {
  return [h("div", { class: "narrow" },
    h("h1", { class: "page-title" }, t.account),
    h("p", { class: "muted" }, t.yourName(me.name)),
    h("button", { class: "button", type: "button", onclick: async () => {
      try {
        await api("/logout", {});
        me = null;
        go("/");
      } catch (err) {
        toast(err.message);
      }
    } }, t.logout),
    h("div", null, languageButton()),
    h("section", null,
      h("h2", null, t.changePassword),
      h("p", null, t.changePasswordWhy),
      form([oldPassword(t.currentPassword), newPassword(t.newPassword)], t.changePassword, async (f) => {
        const [key, newKey] = await Promise.all([deriveKey(me.name, f.current), deriveKey(me.name, f.password)]);
        showRecovery((await api("/password", { key, newKey })).recoveryCode);
      }),
    ),
    h("section", null,
      h("h2", null, t.deleteAccount),
      h("p", null, t.deleteWhy),
      form([oldPassword()], t.deleteAccount, async (f) => {
        const key = await deriveKey(me.name, f.current);
        if (!confirm(t.deleteConfirm)) return;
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
    h("a", { class: "logo", href: "/", "aria-label": t.navHome }, "IMHO"),
    h("nav", { "aria-label": t.navMain },
      h("a", { href: "/persone", "aria-current": at("/persone") }, t.people),
      h("a", { href: "/@" + me.name, "aria-current": at("/@" + me.name) }, me.name)),
    h("a", { class: "button", href: "/consiglia" }, t.recommend),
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
    if (pathname === "/consiglia") page = recommendPage(params), title = t.recommend;
    else if (pathname === "/persone") page = await peoplePage(), title = t.people;
    else if (pathname === "/account") page = accountPage(), title = t.account;
    else if ((m = pathname.match(/^\/@(\w+)$/))) page = await profilePage(m[1]), title = m[1];
    else if ((m = pathname.match(/^\/opera\/(\d+)$/))) page = await itemPage(m[1]);
    else page = await feedPage();
  } catch (err) {
    if (!me) return;
    page = [h("div", { class: "empty" },
      h("h1", null, err.status === 404 ? t.notFound : t.trouble),
      h("p", null, err.message),
      h("a", { class: "button", href: "/" }, t.backToShelf))];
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
    main.replaceChildren(h("div", { class: "empty" }, h("h1", null, t.trouble), h("p", null, err.message),
      h("button", { class: "button", type: "button", onclick: boot }, t.retry)));
  }
}
boot();
