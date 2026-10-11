// Шарим-Шеф: floating chat button (bottom right) + chat sheet.
// The model key lives on the server; this file only talks to /api/chef/* on the same origin.

const AVATAR = "./assets/chef-a-256.webp";
const API = `${location.origin}/api/chef`;
const ENABLED_HOSTS = /^((www\.)?sharimzharim\.pro|localhost|127\.0\.0\.1)$/;
const MAX_INPUT = 500;
const SESSION_KEY = "sharim-chef-session";
const LOG_KEY = "sharim-chef-log";
const HINT_KEY = "sharim-chef-hint";
const SUGGESTIONS = [
  "Что приготовить из курицы и риса?",
  "Завтрак на двоих до 800 ₽ за 20 минут",
  "Сколько калорий в шаверме?",
  "Хочу что-то сытное, но не готовить",
];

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
  fab.innerHTML = `<img src="${AVATAR}" alt="" width="64" height="64"><span class="chef-fab-bubble" hidden>Спроси Шефа!</span>`;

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
    <form class="chef-form">
      <textarea rows="1" maxlength="${MAX_INPUT}" placeholder="Ваш вопрос Шефу…" aria-label="Вопрос Шефу"></textarea>
      <button type="submit" class="chef-send" aria-label="Отправить">➤</button>
    </form>
    <p class="chef-foot">Отвечает ИИ. Стоимость и калории — примерные. <span class="chef-left"></span></p>`;
  document.body.append(fab, panel);
  return { fab, panel, log: panel.querySelector(".chef-log"), form: panel.querySelector(".chef-form"),
    input: panel.querySelector("textarea"), send: panel.querySelector(".chef-send"),
    left: panel.querySelector(".chef-left"), bubble: fab.querySelector(".chef-fab-bubble") };
}

export async function initChefWidget() {
  if (!ENABLED_HOSTS.test(location.hostname)) return;
  try {
    const status = await fetch(`${API}/status`, { cache: "no-store" }).then(r => r.json());
    if (!status.enabled) return;
  } catch { return; }

  const ui = build();
  document.body.classList.add("chef-ready");
  const history = JSON.parse(store.get("sessionStorage", LOG_KEY) || "[]");
  let busy = false;

  const persist = () => store.set("sessionStorage", LOG_KEY, JSON.stringify(history.slice(-30)));
  const scroll = () => { ui.log.scrollTop = ui.log.scrollHeight; };

  function bubble(entry) {
    const row = el("div", `chef-msg chef-${entry.who}`);
    const body = el("div", "chef-text");
    if (entry.who === "chef") body.append(sanitize(entry.html)); else body.textContent = entry.text;
    row.append(body);
    const extra = el("div", "chef-actions");
    for (const item of entry.menu || []) {
      const b = el("button", "chef-chip chef-chip-menu", `Открыть «${item.name}»`);
      b.type = "button";
      b.addEventListener("click", () => { close(); window.dispatchEvent(new CustomEvent("sharim:open-product", { detail: { id: item.id } })); });
      extra.append(b);
    }
    for (const action of entry.buttons || []) {
      const b = el("button", "chef-chip", action.text);
      b.type = "button";
      b.addEventListener("click", () => ask({ action: action.action }, action.text));
      extra.append(b);
    }
    if (extra.childElementCount) row.append(extra);
    ui.log.append(row);
    scroll();
  }

  function greet() {
    bubble({ who: "chef", html: "Привет! Я <b>Шарим-Шеф</b> 👨‍🍳 Подскажу рецепт из того, что есть дома, посчитаю примерную стоимость и калории, помогу выбрать из нашего меню." });
    const chips = el("div", "chef-actions chef-suggest");
    for (const text of SUGGESTIONS) {
      const b = el("button", "chef-chip", text);
      b.type = "button";
      b.addEventListener("click", () => { chips.remove(); ask({ message: text }, text); });
      chips.append(b);
    }
    ui.log.append(chips);
  }

  async function ask(payload, shown) {
    if (busy) return;
    busy = true;
    ui.send.disabled = true;
    const mine = { who: "me", text: shown };
    history.push(mine); bubble(mine); persist();
    const thinking = el("div", "chef-msg chef-chef chef-thinking");
    thinking.innerHTML = `<div class="chef-text">Шеф думает<span class="chef-dots"><i></i><i></i><i></i></span></div>`;
    ui.log.append(thinking); scroll();
    const slow = setTimeout(() => { thinking.querySelector(".chef-text").firstChild.textContent = "Шеф ищет и считает — ещё немного"; }, 15000);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 140000);
    let answer;
    try {
      const response = await fetch(`${API}/chat`, {
        method: "POST", signal: abort.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId(), init_data: telegram?.initData || "", ...payload }),
      });
      const data = await response.json().catch(() => ({}));
      answer = data.html ? data : { html: response.status === 429 ? "Слишком много вопросов подряд — подождите минутку." : "Связь с кухней потерялась. Попробуйте ещё раз." };
      if (typeof data.remaining === "number") ui.left.textContent = `Осталось вопросов сегодня: ${data.remaining}.`;
    } catch {
      answer = { html: "Связь с кухней потерялась. Попробуйте ещё раз." };
    } finally {
      clearTimeout(slow); clearTimeout(timer);
      thinking.remove();
      busy = false;
      ui.send.disabled = false;
    }
    const entry = { who: "chef", html: answer.html, buttons: answer.buttons || [], menu: answer.menu || [] };
    history.push(entry); bubble(entry); persist();
  }

  function open() {
    ui.panel.hidden = false;
    document.body.classList.add("chef-open");
    ui.bubble.hidden = true;
    store.set("localStorage", HINT_KEY, "1");
    if (!ui.log.childElementCount) { history.length ? history.forEach(bubble) : greet(); }
    if (!matchMedia("(pointer: coarse)").matches) ui.input.focus();
    scroll();
  }
  function close() {
    ui.panel.hidden = true;
    document.body.classList.remove("chef-open");
  }

  ui.fab.addEventListener("click", () => (ui.panel.hidden ? open() : close()));
  ui.panel.querySelector(".chef-close").addEventListener("click", close);
  document.addEventListener("keydown", event => { if (event.key === "Escape" && !ui.panel.hidden) close(); });
  ui.form.addEventListener("submit", event => {
    event.preventDefault();
    const text = ui.input.value.trim().slice(0, MAX_INPUT);
    if (!text || busy) return;
    ui.input.value = ""; ui.input.style.height = "";
    ui.log.querySelector(".chef-suggest")?.remove();
    ask({ message: text }, text);
  });
  ui.input.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); ui.form.requestSubmit(); }
  });
  ui.input.addEventListener("input", () => { ui.input.style.height = ""; ui.input.style.height = `${Math.min(ui.input.scrollHeight, 120)}px`; });
  ui.log.addEventListener("click", event => {
    const link = event.target.closest("a[href^='https://']");
    if (link && telegram?.openLink) { event.preventDefault(); telegram.openLink(link.href); }
  });

  // Keep the button above the cart bar.
  const cartBar = document.getElementById("cart-bar");
  if (cartBar) {
    const sync = () => document.body.classList.toggle("chef-cart", !cartBar.hidden);
    new MutationObserver(sync).observe(cartBar, { attributes: true, attributeFilter: ["hidden"] });
    sync();
  }

  if (!store.get("localStorage", HINT_KEY)) {
    setTimeout(() => { if (ui.panel.hidden) ui.bubble.hidden = false; }, 3500);
    setTimeout(() => { ui.bubble.hidden = true; }, 11500);
  }
}
