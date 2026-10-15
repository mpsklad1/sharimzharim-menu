// Шарим-Шеф: floating chat button (bottom right) + chat sheet.
// The model key lives on the server; this file only talks to /api/chef/* on the same origin.

import { ChefVoice, voiceSupported } from "./chef-voice.js?v=20261011-quiet";

// Resolved against this script's URL, so the widget works on /recipe/<id> pages too.
const AVATAR = new URL("./assets/mascot-head-256.webp", import.meta.url).href;
const MASCOT = new URL("./assets/mascot-circle-320.webp", import.meta.url).href;
const API = `${location.origin}/api/chef`;
const ENABLED_HOSTS = /^((www\.)?sharimzharim\.pro|localhost|127\.0\.0\.1)$/;
const MAX_INPUT = 500;
const SESSION_KEY = "sharim-chef-session";
const LOG_KEY = "sharim-chef-log";
const HINT_KEY = "sharim-chef-hint";
const SAVED_KEY = "sharim-chef-recipes";

// Recipes the visitor received, kept in this browser (no account needed).
function savedRecipes() {
  // Lists saved before the dedup shipped still hold twins — keep the first (newest) of each title on every read.
  try {
    const seen = new Set();
    return JSON.parse(store.get("localStorage", SAVED_KEY) || "[]").filter(r => {
      const key = (r.title || "").trim().toLowerCase();
      if (!r.id || seen.has(key)) return false;
      seen.add(key); return true;
    });
  } catch { return []; }
}
function rememberRecipe(entry) {
  if (!entry.recipe || !entry.links?.recipe_id) return;
  // Same dish asked twice yields two cards with one title — keep the newest, the list must read as distinct dishes.
  const title = (entry.recipe.title || "").trim();
  const list = savedRecipes().filter(r => r.id !== entry.links.recipe_id && (r.title || "").trim().toLowerCase() !== title.toLowerCase());
  list.unshift({ id: entry.links.recipe_id, title });
  store.set("localStorage", SAVED_KEY, JSON.stringify(list.slice(0, 20)));
}
const FALLBACK_SUGGESTIONS = ["Что приготовить из курицы и риса?", "Завтрак на двоих без яиц", "Сколько калорий в шаверме?", "Хочу что-то сытное, но не готовить"];

const telegram = window.Telegram?.WebApp;
const store = {
  get(area, key) { try { return window[area].getItem(key); } catch { return null; } },
  set(area, key, value) { try { window[area].setItem(key, value); } catch { /* private mode */ } },
};

function sessionId() {
  let id = store.get("localStorage", SESSION_KEY);
  if (!/^[0-9a-f-]{36}$/.test(id || "")) {
    id = crypto.randomUUID?.() || "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c =>
      (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
    store.set("localStorage", SESSION_KEY, id);
  }
  return id;
}

// Server output is already escaped; this is a second, independent allowlist: <b>, <i>, <a href="https://…">.
function sanitize(html) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const out = document.createDocumentFragment();
  const walk = (node, target) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) { target.append(child.textContent); continue; }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName.toLowerCase();
      if (tag === "b" || tag === "i") {
        const el = document.createElement(tag); walk(child, el); target.append(el);
      } else if (tag === "a" && /^https:\/\//i.test(child.getAttribute("href") || "")) {
        const a = document.createElement("a");
        a.href = child.getAttribute("href"); a.target = "_blank"; a.rel = "noopener noreferrer";
        walk(child, a); target.append(a);
      } else {
        walk(child, target);
      }
    }
  };
  walk(doc.body.firstChild, out);
  return out;
}

// Structured recipe → real table (ingredients for 1 and 2 portions), cost, steps, calories.
// Inside the Mini App: a native Telegram message (Bot API 8.0) — the chat picker opens right in Telegram.
async function shareViaTelegram(recipeId) {
  if (!recipeId || !telegram?.initData || typeof telegram.shareMessage !== "function" || !telegram.isVersionAtLeast?.("8.0")) return null;
  try {
    const res = await fetch(`${API}/share/prepare`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId(), init_data: telegram.initData, recipe_id: recipeId }), signal: AbortSignal.timeout(8000) });
    const data = res.ok ? await res.json() : null;
    if (!data?.prepared_id) return null;
    return await new Promise(resolve => telegram.shareMessage(data.prepared_id, sent => resolve(sent ? "shared" : "cancel")));
  } catch { return null; }
}

async function shareRecipe(links, title) {
  const text = links.share_text || `${title} — рецепт от Шарим-Шефа #ШаримЖарим`;
  const native = await shareViaTelegram(links.recipe_id);
  if (native) return native;
  if (telegram?.openTelegramLink && telegram.initData) {
    // Share the site page: Telegram renders its preview (dish photo, facts); the page itself opens the bot.
    telegram.openTelegramLink(`https://t.me/share/url?${new URLSearchParams({ url: links.share_url, text })}`);
    return "tg";
  }
  if (navigator.share) {
    try { await navigator.share({ title, text, url: links.share_url }); return "shared"; } catch { return "cancel"; }
  }
  try { await navigator.clipboard.writeText(links.share_url); return "copied"; } catch { return "fail"; }
}

function recipeCard(r, links) {
  const card = el("div", "chef-recipe");
  // Dish photo: shown if already generated, otherwise a button generates it on demand (~1 min).
  const picBox = el("div", "chef-dish");
  const showPic = url => { picBox.replaceChildren(); const pic = el("img", "chef-dish-img"); pic.src = url; pic.alt = r.title; pic.loading = "lazy"; picBox.append(pic); };
  if (links?.image_url) showPic(links.image_url);
  else if (links?.recipe_id) {
    const btn = el("button", "chef-chip chef-chip-dish", "🖼 Показать, как выглядит блюдо");
    btn.type = "button";
    btn.addEventListener("click", async () => {
      btn.disabled = true; btn.textContent = "Шеф рисует блюдо, около минуты…";
      try {
        let res, data;
        for (const delay of [0, 4000]) {  // one quiet retry: nginx answers 502/503 while the bot restarts
          if (delay) await new Promise(r => setTimeout(r, delay));
          res = await fetch(`${API}/recipe/${links.recipe_id}/image`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
          data = await res.json().catch(() => ({}));
          if (![502, 503, 504].includes(res.status) || data.error === "images_cap") break;
        }
        if (res.ok && data.image_url) { links.image_url = data.image_url; showPic(data.image_url); return; }
        btn.textContent = data.html || "Сегодня Шеф больше не рисует — попробуйте завтра.";
      } catch { btn.textContent = "Не получилось нарисовать. Попробуйте позже."; btn.disabled = false; }
    });
    picBox.append(btn);
  }
  // A ready photo is the hero above the title; the «draw it» button sits under the facts, not above the name.
  if (links?.image_url) card.append(picBox);
  card.append(el("h4", null, r.title));
  // The three facts people decide by, readable before the table.
  const facts = [r.time_min ? `⏱ ${r.time_min} мин` : "", r.kcal_per_portion ? `🔥 ~${r.kcal_per_portion} ккал` : "",
                 r.cost ? `💸 ~${r.cost.min}–${r.cost.max} ₽` : "", r.difficulty || ""].filter(Boolean);
  if (facts.length) {
    const strip = el("div", "chef-facts");
    for (const fact of facts) strip.append(el("span", null, fact));
    card.append(strip);
  }
  if (!links?.image_url) card.append(picBox);
  const table = el("table", "chef-table");
  const head = el("tr");
  const portions = Number(r.portions) || 2;  // explicit on cards since 13.10; older cards listed 2 portions
  for (const label of ["Состав", "1 порц.", `${portions} порц.`]) head.append(el("th", null, label));
  table.append(head);
  for (const row of r.ingredients || []) {
    const tr = el("tr");
    tr.append(el("td", null, row.name), el("td", "chef-num", row.one), el("td", "chef-num", row.two));
    table.append(tr);
  }
  card.append(table);
  const portionsWord = n => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "порция" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "порции" : "порций"}`;
  if (r.cost) card.append(el("p", "chef-recipe-line", `💸 Продукты: ~${r.cost.min}–${r.cost.max} ₽ на ${portionsWord(Number(r.cost.portions) || 2)} (цены «${r.cost.store}», примерно)`));
  card.append(el("h5", null, "Приготовление"));  // time and difficulty are in the facts strip
  const ol = el("ol");
  for (const step of r.steps || []) ol.append(el("li", null, step));
  card.append(ol);
  if (r.kcal_per_portion) card.append(el("p", "chef-recipe-line", `🔥 ~${r.kcal_per_portion} ккал на порцию`));
  card.append(el("p", "chef-recipe-note", "Цена и калории — примерная оценка. При аллергии проверяйте состав."));
  if (links?.share_url) {
    const share = el("button", "chef-share", "Поделиться рецептом");
    share.type = "button";
    share.addEventListener("click", async () => {
      // A shared recipe is the viral moment: start the dish photo now so the opened page already has it.
      const dishBtn = card.querySelector(".chef-chip-dish");
      if (!links.image_url && dishBtn && !dishBtn.disabled) dishBtn.click();
      const result = await shareRecipe(links, r.title);
      if (result === "tg" || result === "shared" || result === "cancel") return;
      // No share sheet (desktop, some WebViews): give the two places people actually send recipes, plus the link.
      if (result === "copied") { share.textContent = "Ссылка скопирована ✓"; setTimeout(() => { share.textContent = "Поделиться рецептом"; }, 2500); }
      if (!card.querySelector(".chef-share-box")) {
        const box = el("div", "chef-share-box chef-tell-box");
        const text = links.share_text || `${r.title} — рецепт от Шарим-Шефа #ШаримЖарим`;
        const targets = [["Telegram", `https://t.me/share/url?${new URLSearchParams({ url: links.share_url, text })}`],
                         ["WhatsApp", `https://wa.me/?${new URLSearchParams({ text: `${text} ${links.share_url}` })}`]];
        for (const [label, href] of targets) {
          const a = el("a", "chef-chip", `Отправить в ${label}`); a.href = href; a.target = "_blank"; a.rel = "noopener";
          box.append(a);
        }
        const field = el("input", "chef-share-url"); field.readOnly = true; field.value = links.share_url;
        field.addEventListener("focus", () => field.select());
        box.append(field);
        card.append(box);
      }
      if (result === "fail") { const field = card.querySelector(".chef-share-url"); field.focus(); field.select(); try { document.execCommand("copy"); } catch { /* ok */ } }
    });
    card.append(share);
  }
  return card;
}

// Downscale a photo in the browser: ≤1024 px JPEG keeps the upload at a few hundred KB.
function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
      resolve({ dataUrl, b64: dataUrl.split(",")[1] });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bad image")); };
    img.src = url;
  });
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function build() {
  const fab = el("button", "chef-fab");
  fab.type = "button";
  fab.setAttribute("aria-label", "Спросить Шарим-Шефа");
  fab.innerHTML = `<span class="chef-fab-figure"><img src="${MASCOT}" alt="" width="320" height="320"></span><span class="chef-fab-bubble" hidden>Спроси Шефа!</span>`;

  const panel = el("section", "chef-panel");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Шарим-Шеф");
  panel.hidden = true;
  panel.innerHTML = `
    <header class="chef-head">
      <img src="${AVATAR}" alt="" width="44" height="44">
      <div><strong>Шарим-Шеф</strong><small>Придумай. Посчитай. Приготовь.</small></div>
      <button type="button" class="chef-close" aria-label="Закрыть"><span class="icon icon-x" aria-hidden="true"></span></button>
    </header>
    <div class="chef-log" aria-live="polite"></div>
    <div class="chef-voice-stage" hidden>
      <div class="chef-voice-avatar"><span class="chef-voice-ring"></span><img src="${AVATAR}" alt="" width="120" height="120"></div>
      <strong class="chef-voice-status">Подключаюсь…</strong>
      <small>Говорите — Шеф слушает. Перебить: скажите что-нибудь или нажмите на шефа.</small>
      <button type="button" class="chef-voice-stop">Закончить разговор</button>
    </div>
    <form class="chef-form">
      <textarea rows="1" maxlength="${MAX_INPUT}" placeholder="Что есть дома?" aria-label="Вопрос Шефу" enterkeyhint="send" autocomplete="off" autocapitalize="sentences"></textarea>
      <button type="button" class="chef-photo" aria-label="Прислать фото продуктов" title="Фото холодильника или продуктов">📷</button>
      <input type="file" class="chef-file" accept="image/*" capture="environment" hidden>
      <button type="button" class="chef-mic" aria-label="Поговорить с Шефом голосом" title="Поговорить голосом" hidden>🎙</button>
      <button type="submit" class="chef-send" aria-label="Отправить" title="Отправить (Enter)">➤</button>
    </form>
    <p class="chef-foot">Отвечает ИИ. Стоимость и калории — примерные. <span class="chef-left"></span></p>`;
  document.body.append(fab, panel);
  return { fab, panel, log: panel.querySelector(".chef-log"), form: panel.querySelector(".chef-form"),
    input: panel.querySelector("textarea"), send: panel.querySelector(".chef-send"),
    left: panel.querySelector(".chef-left"), bubble: fab.querySelector(".chef-fab-bubble"),
    mic: panel.querySelector(".chef-mic"), stage: panel.querySelector(".chef-voice-stage"),
    photo: panel.querySelector(".chef-photo"), file: panel.querySelector(".chef-file"),
    stageStatus: panel.querySelector(".chef-voice-status"), ring: panel.querySelector(".chef-voice-ring"),
    stop: panel.querySelector(".chef-voice-stop") };
}

export async function initChefWidget() {
  if (!ENABLED_HOSTS.test(location.hostname)) return;
  let status;
  try {
    status = await fetch(`${API}/status`, { cache: "no-store" }).then(r => r.json());
    if (!status.enabled) return;
  } catch { return; }

  const ui = build();
  document.body.classList.add("chef-ready");
  const history = JSON.parse(store.get("sessionStorage", LOG_KEY) || "[]");
  let busy = false;

  // Photo previews are data: URLs of hundreds of KB — keep them in memory only, never in storage.
  const persist = () => store.set("sessionStorage", LOG_KEY, JSON.stringify(history.slice(-30).map(e => e.image ? { ...e, image: null, text: e.text } : e)));
  const scroll = () => { ui.log.scrollTop = ui.log.scrollHeight; };

  function bubble(entry, existing, before) {
    const row = existing || el("div", `chef-msg chef-${entry.who}`);
    row.replaceChildren();
    const body = el("div", "chef-text");
    if (entry.who === "chef" && entry.recipe) {
      if (entry.intro) body.append(sanitize(entry.intro));
      body.append(recipeCard(entry.recipe, entry.links));
    } else if (entry.who === "chef") body.append(sanitize(entry.html)); else body.textContent = entry.text;
    if (entry.who === "me" && entry.image) { const pic = el("img", "chef-photo-preview"); pic.src = entry.image; pic.alt = ""; body.prepend(pic); }
    row.append(body);
    const isList = entry.kind === "shop" && typeof entry.html === "string" && entry.html.includes("☐");
    if (isList) {
      // Each «☐ item» line is its own element: a tap ticks exactly that line (the list used to be one text
      // node, so any tap ticked the first unticked item). Ticked lines are struck through; state persists.
      for (const node of [...body.childNodes]) {
        if (node.nodeType !== Node.TEXT_NODE || !/[☐☑]/.test(node.textContent)) continue;
        const frag = document.createDocumentFragment();
        node.textContent.split("\n").forEach((line, i, all) => {
          if (/^[☐☑] /.test(line)) {
            const item = el("span", "chef-tick" + (line.startsWith("☑") ? " chef-ticked" : ""), line);
            item.setAttribute("role", "checkbox"); item.setAttribute("aria-checked", String(line.startsWith("☑")));
            frag.append(item);
          } else frag.append(document.createTextNode(line));
          if (i < all.length - 1) frag.append(document.createTextNode("\n"));
        });
        node.replaceWith(frag);
      }
      body.addEventListener("click", event => {
        const item = event.target.closest(".chef-tick");
        if (!item) return;
        const ticked = !item.classList.contains("chef-ticked");
        item.classList.toggle("chef-ticked", ticked);
        item.setAttribute("aria-checked", String(ticked));
        item.textContent = (ticked ? "☑" : "☐") + item.textContent.slice(1);
        entry.html = body.innerHTML.replace(/<span class="chef-tick[^"]*"[^>]*>([^<]*)<\/span>/g, "$1");
        persist();
      });
    }
    if (isList) {
      row.dataset.list = "1";
      const copy = el("button", "chef-chip chef-chip-copy", "📋 Скопировать список");
      copy.type = "button";
      copy.addEventListener("click", async () => {
        const text = body.innerText.trim();
        try { await navigator.clipboard.writeText(text); copy.textContent = "Скопировано ✓"; }
        catch {
          const range = document.createRange(); range.selectNodeContents(body);
          const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
          try { document.execCommand("copy"); copy.textContent = "Скопировано ✓"; } catch { copy.textContent = "Выделите и скопируйте текст"; }
        }
        setTimeout(() => { copy.textContent = "📋 Скопировать список"; }, 2500);
      });
      const actions = el("div", "chef-actions"); actions.append(copy); row.append(actions);
    }
    const extra = el("div", "chef-actions");
    for (const item of entry.menu || []) {
      const b = el("button", "chef-chip chef-chip-menu", `Открыть «${item.name}»`);
      b.type = "button";
      b.addEventListener("click", () => {
        if (!window.sharimCanOpenProduct) { location.href = `${location.origin}/#product=${item.id}`; return; }
        close(); window.dispatchEvent(new CustomEvent("sharim:open-product", { detail: { id: item.id } }));
      });
      extra.append(b);
    }
    (entry.options || []).forEach((name, index) => {
      const b = el("button", "chef-chip chef-chip-option", name);  // numbers matter only in Telegram, where one can type «2»
      b.type = "button";
      b.addEventListener("click", () => ask({ pick: index, option: name }, `Рецепт: ${name}`));
      extra.append(b);
    });
    for (const text of entry.suggest || []) {  // after a refusal: ready questions instead of a dead end
      const b = el("button", "chef-chip", text);
      b.type = "button";
      b.addEventListener("click", () => ask({ message: text }, text));
      extra.append(b);
    }
    for (const action of entry.buttons || []) {
      const b = el("button", "chef-chip", action.text);
      b.type = "button";
      const rid = entry.links?.recipe_id || undefined;
      const names = (entry.recipe?.ingredients || []).map(i => (i.name || "").trim()).filter(Boolean).slice(0, 8);
      // recipe_id lets the server rebuild the card after a restart instead of «не помню, о каком рецепте речь»
      if (action.action === "swap" && names.length) {
        // Usually one product is missing: pick it, and the Chef answers about that one instead of a wall of six swaps.
        b.addEventListener("click", () => {
          const pick = el("div", "chef-actions chef-swap-pick");
          pick.append(el("span", "chef-saved-label", "Чего нет?"));
          for (const name of names) {
            const c = el("button", "chef-chip", name); c.type = "button";
            c.addEventListener("click", () => { pick.remove(); ask({ message: `Чем заменить «${name}» в этом рецепте?`, recipe_id: rid }, `Нет: ${name}`); });
            pick.append(c);
          }
          const all = el("button", "chef-chip", "Все замены сразу"); all.type = "button";
          all.addEventListener("click", () => { pick.remove(); ask({ action: "swap", recipe_id: rid }, action.text); });
          pick.append(all);
          b.replaceWith(pick);
          scroll();
        });
      } else b.addEventListener("click", () => ask({ action: action.action, recipe_id: rid }, action.text));
      extra.append(b);
    }
    if (entry.who === "chef" && entry.recipe && (entry.buttons || []).length) {
      // «Не то» is the most common next step after a card: ask for another dish from the same products, in context.
      const other = el("button", "chef-chip", "Другой вариант");
      other.type = "button";
      other.addEventListener("click", () => ask({ message: `Предложи другой вариант вместо «${entry.recipe.title}» из тех же продуктов`, recipe_id: entry.links?.recipe_id || undefined }, "Другой вариант"));
      extra.append(other);
    }
    if (extra.childElementCount) row.append(extra);
    if (!existing) { if (before && before.parentNode === ui.log) ui.log.insertBefore(row, before); else ui.log.append(row); }
    rememberRecipe(entry);
    scroll();
    return row;
  }

  function greet(intro) {
    // Two short lines on a phone: what to do now, and the two quick ways in. Details come in the answers.
    const ways = (status.voice && voiceSupported() ? "Можно голосом 🎙 или фото продуктов 📷." : "Можно прислать фото продуктов 📷.");
    bubble({ who: "chef", html: intro || (`Привет! Я <b>Шарим-Шеф</b> 👨‍🍳 Напишите, что есть дома, — дам рецепт с ценой и калориями. ${ways}`) });
    const chips = el("div", "chef-actions chef-suggest");
    for (const text of (status.suggestions || FALLBACK_SUGGESTIONS)) {
      const b = el("button", "chef-chip", text);
      b.type = "button";
      b.addEventListener("click", () => { chips.remove(); ask({ message: text }, text); });
      chips.append(b);
    }
    const tell = el("button", "chef-chip chef-chip-tell", "📣 Рассказать друзьям о Шефе");
    tell.type = "button";
    tell.addEventListener("click", async () => {
      const text = "Шарим-Шеф: пишешь, что есть в холодильнике — получаешь рецепт с ценой продуктов и калориями. Бесплатно.";
      const url = "https://t.me/SharimZharimbot?start=chef";
      const result = await shareRecipe({ share_url: `${location.origin}/`, tg_url: url, share_text: text }, "Шарим-Шеф");
      if (result === "tg" || result === "shared" || result === "cancel") return;
      // No share sheet (desktop, some WebViews): the chip silently did nothing. Show where to send it instead.
      if (chips.nextElementSibling?.classList.contains("chef-share-box")) return;
      const box = el("div", "chef-share-box chef-tell-box");
      box.append(el("span", "chef-saved-label", result === "copied" ? "Ссылка скопирована ✓ — или отправьте:" : "Отправьте друзьям:"));
      const links = [["Telegram", `https://t.me/share/url?${new URLSearchParams({ url, text })}`],
                     ["WhatsApp", `https://wa.me/?${new URLSearchParams({ text: `${text} ${url}` })}`]];
      for (const [label, href] of links) {
        const a = el("a", "chef-chip", `Отправить в ${label}`); a.href = href; a.target = "_blank"; a.rel = "noopener";
        box.append(a);
      }
      const field = el("input", "chef-share-url"); field.readOnly = true; field.value = url;
      field.addEventListener("focus", () => field.select());
      box.append(field);
      tell.remove();
      chips.after(box);
      scroll();
    });
    chips.append(tell);
    ui.log.append(chips);
    const saved = savedRecipes();
    if (saved.length) {
      const box = el("div", "chef-actions chef-saved");
      box.append(el("span", "chef-saved-label", "📒 Ваши рецепты:"));
      for (const item of saved.slice(0, 8)) {
        const b = el("button", "chef-chip", item.title);
        b.type = "button";
        b.addEventListener("click", async () => {
          try {
            const data = await fetch(`${API}/recipe/${item.id}`).then(r => r.ok ? r.json() : null);
            if (!data?.recipe) { bubble({ who: "chef", html: "Этот рецепт уже не найти — спросите заново." }); return; }
            const entry = { who: "chef", html: "", recipe: data.recipe, menu: [], links: { share_url: data.share_url, tg_url: data.tg_url, share_text: data.share_text, recipe_id: data.recipe_id, image_url: data.image_url || null },
              buttons: [{ action: "shop", text: "Список покупок" }, { action: "swap", text: "Заменить ингредиент" }, { action: "near", text: "Похожее в ШаримЖарим" }] };
            history.push(entry); bubble(entry); persist();
          } catch { bubble({ who: "chef", html: "Не получилось открыть рецепт. Попробуйте ещё раз." }); }
        });
        box.append(b);
      }
      ui.log.append(box);
    }
  }

  // Opened from a public recipe page: the shared card comes into the chat first, with its buttons, then the offer.
  const sharedRecipeId = () => (document.body.classList.contains("recipe-page") && location.pathname.match(/^\/recipe\/([0-9a-f]{10})$/) || [])[1];
  async function greetWithShared(rid) {
    try {
      const data = await fetch(`${API}/recipe/${rid}`).then(r => r.ok ? r.json() : null);
      if (data?.recipe) {
        const entry = { who: "chef", html: "", recipe: data.recipe, menu: [], links: { share_url: data.share_url, tg_url: data.tg_url, share_text: data.share_text, recipe_id: data.recipe_id, image_url: data.image_url || null },
          buttons: [{ action: "shop", text: "Список покупок" }, { action: "swap", text: "Заменить ингредиент" }, { action: "near", text: "Похожее в ШаримЖарим" }] };
        history.push(entry); bubble(entry); persist();
      }
    } catch { /* the page already shows the recipe */ }
    greet("Это рецепт от <b>Шарим-Шефа</b> 👨‍🍳 Хотите свой — напишите, что есть дома, пришлите фото продуктов 📷 или выберите:");
    scroll();
  }

  async function ask(payload, shown) {
    if (busy) return;
    busy = true;
    ui.send.disabled = true;
    const mine = { who: "me", text: shown, image: payload.preview || null };
    delete payload.preview;
    history.push(mine); bubble(mine); persist();
    const thinking = el("div", "chef-msg chef-chef chef-thinking");
    thinking.innerHTML = `<div class="chef-text">Шеф думает<span class="chef-dots"><i></i><i></i><i></i></span></div>`;
    ui.log.append(thinking); scroll();
    // A card takes 10–30 s; naming the stage makes the wait feel shorter than three silent dots.
    const stages = payload.pick !== undefined || payload.option
      ? [[4000, "Шеф подбирает продукты"], [10000, "Считает порции и цену в Пятёрочке"], [17000, "Записывает шаги"], [26000, "Почти готово — проверяет калории"]]
      : payload.action === "swap" ? [[4000, "Шеф подбирает замены"], [12000, "Прикидывает, как изменится вкус"]]
      : payload.action === "near" ? [[4000, "Шеф смотрит меню #ШаримЖарим"], [12000, "Выбирает самое похожее"]]
      : payload.image_b64 ? [[4000, "Шеф разглядывает продукты"], [12000, "Придумывает, что из них выйдет"]]
      : [[6000, "Шеф перебирает варианты"], [15000, "Шеф ищет и считает — ещё немного"]];
    const slow = stages.map(([at, text]) => setTimeout(() => { thinking.querySelector(".chef-text").firstChild.textContent = text; }, at));
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 140000);
    let answer;
    // Mobile networks drop requests mid-flight; one retry hides most "связь потерялась" cases.
    const request = () => fetch(`${API}/chat`, {
      method: "POST", signal: abort.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId(), init_data: telegram?.initData || "", ...payload }),
    });
    try {
      let response, data;
      // Mobile networks drop requests mid-flight, and a bot restart answers 503 "restarting" for a few seconds:
      // both are retried quietly instead of asking the visitor to resend.
      for (const delay of [0, 2000, 5000, 6000]) {
        if (delay) await new Promise(r => setTimeout(r, delay));
        try { response = await request(); }
        catch (error) { if (abort.signal.aborted || delay === 6000) throw error; continue; }
        data = await response.json().catch(() => ({}));
        // 502/504 come from nginx while the bot restarts (a few seconds): retry like "restarting".
        const transient = (response.status === 503 && data.error === "restarting") || response.status === 502 || response.status === 504;
        if (!transient || delay === 6000) break;
      }
      answer = data.html ? data : { html: response.status === 429 ? "Слишком много вопросов подряд — подождите минутку." : "Связь с кухней потерялась. Попробуйте ещё раз." };
      // The daily counter nags when there is plenty left; show it only when it starts to matter.
      if (typeof data.remaining === "number") ui.left.textContent = data.remaining <= 5 ? `Осталось вопросов сегодня: ${data.remaining}.` : "";
    } catch {
      answer = { html: "Связь с кухней потерялась. Попробуйте ещё раз." };
    } finally {
      slow.forEach(clearTimeout); clearTimeout(timer);
      thinking.remove();
      busy = false;
      ui.send.disabled = false;
    }
    const entry = { who: "chef", html: answer.html, buttons: answer.buttons || [], menu: answer.menu || [], recipe: answer.recipe || null, options: answer.options || [], suggest: answer.suggest || [], kind: payload.action || null,
      links: answer.share_url ? { share_url: answer.share_url, tg_url: answer.tg_url, share_text: answer.share_text, recipe_id: answer.recipe_id, image_url: answer.image_url || null } : null };
    if (entry.recipe) entry.intro = answer.html.split("<b>")[0].trim();
    history.push(entry);
    const row = bubble(entry);
    persist();
    // A card is taller than the screen: start reading from its top, not from the buttons under it.
    if (row && row.offsetHeight > ui.log.clientHeight - 24) ui.log.scrollTop = row.offsetTop - 8;
  }

  // iOS keyboard: the layout viewport keeps its size, only visualViewport shrinks. Pin the panel to the
  // visible area so the input never hides under the keyboard and Safari has nothing to "scroll into view".
  const vv = window.visualViewport;
  let fitRaf = 0;
  function fit() {
    if (!vv || ui.panel.hidden) return;
    // The keyboard can only be open while the input is focused; anything else is a stale offset.
    const typing = document.activeElement === ui.input;
    const kb = typing ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
    ui.panel.style.setProperty("--kb", `${kb}px`);
    if (typing) ui.panel.style.setProperty("--vvh", `${vv.height}px`); else ui.panel.style.removeProperty("--vvh");
    if (window.scrollY) window.scrollTo(0, 0);
    scroll();
  }
  const scheduleFit = () => { cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(fit); };
  vv?.addEventListener("resize", scheduleFit);
  vv?.addEventListener("scroll", scheduleFit);
  window.addEventListener("resize", scheduleFit);
  telegram?.onEvent?.("viewportChanged", scheduleFit);
  telegram?.onEvent?.("backButtonClicked", () => { if (!ui.panel.hidden) close(); });
  ui.input.addEventListener("focus", () => { setTimeout(fit, 50); setTimeout(fit, 350); });
  ui.input.addEventListener("blur", () => { fit(); setTimeout(fit, 100); setTimeout(fit, 400); });

  function open() {
    ui.panel.hidden = false;
    document.body.classList.add("chef-open");
    document.body.dataset.chefScroll = String(window.scrollY);
    telegram?.disableVerticalSwipes?.();
    telegram?.BackButton?.show?.();  // Android back closes the chat, not the whole Mini App
    fit();
    ui.bubble.hidden = true;
    store.set("localStorage", HINT_KEY, "1");
    // Funnel counter for the owner's evening report: one mark per page load, never blocks the chat.
    if (!open.counted) {
      open.counted = true;
      fetch(`${API}/opened`, { method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
        body: JSON.stringify({ session_id: sessionId() }) }).catch(() => {});
    }
    if (!ui.log.childElementCount) { history.length ? history.forEach(entry => bubble(entry)) : (sharedRecipeId() ? greetWithShared(sharedRecipeId()) : greet()); }
    if (!matchMedia("(pointer: coarse)").matches) ui.input.focus();
    scroll();
  }
  // ── Voice ──────────────────────────────────────────────────────────────────
  const VOICE_STATUS = { connecting: "Подключаюсь…", listening: "Слушаю…", thinking: "Шеф думает…", speaking: "Шеф говорит…" };
  const VOICE_END = {
    time: "Разговор шёл 10 минут — начните новый, если хотите продолжить.",
    busy: "Шеф сейчас занят разговорами. Попробуйте чуть позже или напишите текстом.",
    mic: "Нет доступа к микрофону. Разрешите его в настройках браузера или Telegram.",
    network: "Связь с Шефом прервалась. Попробуйте ещё раз.",
    closed: "Разговор завершён.",
    quiet: "Было тихо больше минуты — разговор закрыт. Нажмите 🎙, чтобы продолжить.",
  };
  let voice = null;
  let live = null; // {key, entry, row} — chef reply being spoken right now
  const escapeHtml = text => text.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

  function voiceMode(on) {
    ui.stage.hidden = !on;
    ui.form.hidden = on;
    ui.panel.classList.toggle("chef-voice-on", on);
  }

  function startVoice() {
    if (voice || busy) return;
    ui.log.querySelector(".chef-suggest")?.remove();
    voiceMode(true);
    live = null;
    voice = new ChefVoice(API, {
      onPhase: phase => {
        ui.stageStatus.textContent = VOICE_STATUS[phase] || "";
        ui.stage.dataset.phase = phase;
        if (phase === "listening" && live) { history.push(live.entry); persist(); live = null; }
      },
      onLevel: rms => { ui.ring.style.transform = `scale(${1 + Math.min(rms * 6, 0.45)})`; },
      // Transcription of the user's words often arrives after the chef has started answering:
      // keep the conversation order by placing it above the chef's live bubble.
      onUser: text => {
        const entry = { who: "me", text: `🎙 ${text}` };
        if (live) { const at = history.indexOf(live.entry); at >= 0 ? history.splice(at, 0, entry) : history.push(entry); }
        else history.push(entry);
        bubble(entry, null, live?.row);
        persist();
      },
      onChef: (text, key) => {
        if (!live || live.key !== key) {
          if (live) { history.push(live.entry); persist(); }
          live = { key, entry: { who: "chef", html: "", menu: [] } };
          live.row = bubble(live.entry);
        }
        live.entry.html = escapeHtml(text);
        bubble(live.entry, live.row);
      },
      onRecipe: (recipe, links) => {
        if (live) { history.push(live.entry); persist(); live = null; }
        const entry = { who: "chef", html: "", recipe, menu: [], links, buttons: [
          { action: "shop", text: "Список покупок" }, { action: "swap", text: "Заменить ингредиент" }, { action: "near", text: "Похожее в ШаримЖарим" }] };
        history.push(entry); bubble(entry); persist();
      },
      onMenu: items => {
        const target = live || (live = { key: -1, entry: { who: "chef", html: "Вот что есть у нас в меню:", menu: [] } });
        target.entry.menu = items;
        target.row = bubble(target.entry, target.row);
      },
      onEnd: (reason, html) => {
        if (live) { history.push(live.entry); persist(); live = null; }
        voice = null;
        voiceMode(false);
        const text = html || VOICE_END[reason] || (reason === "limit" ? "Голосовые разговоры на сегодня закончились — пишите Шефу текстом." : null);
        if (text && reason !== "user") { const entry = { who: "chef", html: escapeHtml(text) }; history.push(entry); bubble(entry); persist(); }
      },
    });
    void voice.start({ sessionId: sessionId(), initData: telegram?.initData });
  }

  if (status.voice && voiceSupported()) {
    ui.mic.hidden = false;
    ui.mic.classList.add("chef-mic-pulse");
    setTimeout(() => ui.mic.classList.remove("chef-mic-pulse"), 12000);
    ui.mic.addEventListener("click", startVoice);
    ui.stop.addEventListener("click", () => voice?.stop());
    ui.stage.querySelector(".chef-voice-avatar").addEventListener("click", () => { if (voice?.interruptNow()) ui.stageStatus.textContent = "Слушаю…"; });
  }

  function close() {
    voice?.stop();
    ui.input.blur();
    telegram?.disableClosingConfirmation?.();
    ui.panel.hidden = true;
    document.body.classList.remove("chef-open");
    telegram?.enableVerticalSwipes?.();
    if (!document.querySelector("dialog[open]") && !document.querySelector("#game-view:not([hidden])")) telegram?.BackButton?.hide?.();
    const y = Number(document.body.dataset.chefScroll || 0);
    if (y) window.scrollTo(0, y);
  }

  ui.fab.addEventListener("click", () => (ui.panel.hidden ? open() : close()));
  ui.panel.querySelector(".chef-close").addEventListener("click", close);
  document.addEventListener("keydown", event => { if (event.key === "Escape" && !ui.panel.hidden) close(); });
  ui.form.addEventListener("submit", event => {
    event.preventDefault();
    const text = ui.input.value.trim().slice(0, MAX_INPUT);
    if (!text || busy) return;
    ui.input.value = ""; ui.input.style.height = "";
    telegram?.disableClosingConfirmation?.();  // the question is sent, nothing to lose any more
    ui.log.querySelector(".chef-suggest")?.remove();
    ask({ message: text }, text);
  });
  // A half-typed question must not be lost to an accidental swipe-down in the Mini App.
  ui.input.addEventListener("input", () => {
    if (ui.input.value.trim()) telegram?.enableClosingConfirmation?.(); else telegram?.disableClosingConfirmation?.();
  });
  ui.input.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); ui.form.requestSubmit(); }
  });
  ui.input.addEventListener("input", () => { ui.input.style.height = ""; ui.input.style.height = `${Math.min(ui.input.scrollHeight, 120)}px`; });
  ui.log.addEventListener("click", event => {
    const link = event.target.closest("a[href^='https://']");
    if (link && telegram?.openLink) { event.preventDefault(); telegram.openLink(link.href); }
  });

  ui.photo.addEventListener("click", () => { if (!busy) ui.file.click(); });
  ui.file.addEventListener("change", async () => {
    const file = ui.file.files?.[0];
    ui.file.value = "";
    if (!file || busy) return;
    let shrunk;
    try { shrunk = await shrinkImage(file); } catch { showHint("Не удалось прочитать фото"); return; }
    const text = ui.input.value.trim().slice(0, MAX_INPUT);
    ui.input.value = ""; ui.input.style.height = "";
    ui.log.querySelector(".chef-suggest")?.remove();
    ask({ message: text, image_b64: shrunk.b64, mime: "image/jpeg", preview: shrunk.dataUrl }, text || "📷 Что приготовить из этого?");
  });
  function showHint(text) { const entry = { who: "chef", html: text }; bubble(entry); }

  // Keep the button above the cart bar.
  const cartBar = document.getElementById("cart-bar");
  if (cartBar) {
    const sync = () => document.body.classList.toggle("chef-cart", !cartBar.hidden);
    new MutationObserver(sync).observe(cartBar, { attributes: true, attributeFilter: ["hidden"] });
    sync();
  }

  // Deep links for posts and QR codes: sharimzharim.pro/#chef and the Mini App start_param «chef» open the chat at once.
  if (location.hash === "#chef" || telegram?.initDataUnsafe?.start_param === "chef") setTimeout(open, 500);

  // 15.10 owner: the mascot is not a permanent button. It rises, says hello, then jumps off the screen;
  // once per browser session, so reloads and menu navigation do not repeat the show.
  // 15.10 owner: no permanent round button. Once per visit a cartoon Chef walks in from the right edge,
  // waves (two frames), says hello and hops back off the screen. The Chef itself lives in the Telegram bot.
  ui.fab.style.display = "none";
  const GREETED_KEY = "sharim-chef-greeted";
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!store.get("sessionStorage", GREETED_KEY) && !calm && !document.body.classList.contains("recipe-page") && ui.panel.hidden) {
    store.set("sessionStorage", GREETED_KEY, "1");
    const scene = el("div", "chef-scene");
    scene.setAttribute("aria-hidden", "true");
    scene.innerHTML = `<div class="chef-scene-say">Привет! Я ШаримЖарим Шеф 👋<br><small>Подскажу, что приготовить</small></div>
      <div class="chef-scene-body"><img class="chef-scene-idle" src="${new URL("./assets/chef-idle.webp", import.meta.url).href}" alt="">
      <img class="chef-scene-wave-a" src="${new URL("./assets/chef-wave-a.webp", import.meta.url).href}" alt="">
      <img class="chef-scene-wave-b" src="${new URL("./assets/chef-wave-b.webp", import.meta.url).href}" alt=""></div>`;
    document.body.append(scene);
    for (const frame of scene.querySelectorAll(".chef-scene-wave-a, .chef-scene-wave-b")) {
      frame.addEventListener("error", () => scene.classList.add("no-wave"));  // missing frame → body sway instead
    }
    setTimeout(() => scene.classList.add("is-waving"), 900);
    setTimeout(() => scene.classList.add("is-talking"), 1000);
    setTimeout(() => scene.classList.remove("is-talking", "is-waving"), 3900);
    setTimeout(() => scene.classList.add("is-leaving"), 4100);
    setTimeout(() => { scene.remove(); peek(); }, 5300);
  } else if (!document.body.classList.contains("recipe-page")) peek();

  // After the greeting the Chef peeks out from the right edge (half a small head); a tap calls him back.
  function peek() {
    if (document.querySelector(".chef-peek")) return;
    const head = el("button", "chef-peek");
    head.type = "button";
    head.setAttribute("aria-label", "Позвать ШаримЖарим Шефа");
    head.innerHTML = `<img src="${new URL("./assets/mascot-head-256.webp", import.meta.url).href}" alt="" width="64" height="64">`;
    head.addEventListener("click", () => {
      head.classList.add("is-called");
      setTimeout(() => { head.classList.remove("is-called"); open(); }, 380);
    });
    document.body.append(head);
  }
}
