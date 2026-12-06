import { MenuAccount } from '/account.js';
import { initGameLogin } from './game-login.js?v=1';

const entry = document.querySelector('#game-entry');
const dialog = document.querySelector('#game-dialog');
const back = document.querySelector('#game-back');
const status = document.querySelector('#game-status');
const retry = document.querySelector('#game-retry');
const frame = document.querySelector('#game-frame');
const gameLogin = initGameLogin({ onLogin: () => { void launch(); } });
const launchParams = new URLSearchParams(location.hash.slice(1));
const fromTelegram = launchParams.has('tgWebAppData') || launchParams.has('tgWebAppVersion');
let sdk = document.querySelector('#telegram-sdk');
let initializedTelegram;
let visibleBackButton;
let launchNumber = 0;
let account = null;

function initializeTelegram() {
  const app = window.Telegram?.WebApp;
  if (!app?.initData) return null;
  if (app !== initializedTelegram) {
    app.ready();
    app.expand();
    initializedTelegram = app;
  }
  return app;
}

sdk?.addEventListener('load', initializeTelegram, { once: true });
initializeTelegram();

async function getTelegram(retrySdk) {
  const app = initializeTelegram();
  if (app || !fromTelegram) return app;
  if (!sdk) throw new Error('Не удалось загрузить Telegram');
  const previous = sdk;
  const failed = ['error', 'timeout'].includes(sdk.dataset.state);
  if (failed && retrySdk) {
    sdk = document.createElement('script');
    sdk.id = previous.id;
    sdk.src = previous.src;
    sdk.async = true;
    sdk.onload = event => { event.currentTarget.dataset.state = 'loaded'; };
    sdk.onerror = event => { event.currentTarget.dataset.state = 'error'; };
  } else if (failed || sdk.dataset.state === 'loaded') {
    throw new Error('Telegram не подтвердил запуск');
  }
  const script = sdk;
  await new Promise((resolve, reject) => {
    const events = new AbortController();
    const timeout = setTimeout(() => {
      script.dataset.state = 'timeout';
      failedToLoad();
    }, 12000);
    function finish() {
      clearTimeout(timeout);
      events.abort();
    }
    function failedToLoad() {
      finish();
      reject(new Error('Не удалось загрузить Telegram'));
    }
    script.addEventListener('load', () => { finish(); resolve(); }, { signal: events.signal });
    script.addEventListener('error', failedToLoad, { signal: events.signal });
    if (script !== previous) previous.replaceWith(script);
  });
  const loadedApp = initializeTelegram();
  if (!loadedApp) throw new Error('Telegram не подтвердил запуск');
  return loadedApp;
}

// One instance per launch. connect() starts preparation, and takeHandoff()
// requests the next ticket. This frame needs only the first ticket.
class GameAccount extends MenuAccount {
  prepareHandoff() {
    this.preparing ??= super.prepareHandoff();
    return this.preparing;
  }
}

function refreshAccount() {
  if (account?.token) void account.refresh().catch(() => {});
}

async function launch(retrySdk = false) {
  const attempt = ++launchNumber;
  gameLogin.setAvailable(false);
  frame.hidden = true;
  if (frame.hasAttribute('src') && frame.src !== 'about:blank') frame.src = 'about:blank';
  retry.hidden = true;
  status.textContent = 'Открываем игру…';
  status.hidden = false;
  try {
    const telegram = await getTelegram(retrySdk);
    if (attempt !== launchNumber || !dialog.open) return;
    if (telegram?.BackButton && !visibleBackButton) {
      visibleBackButton = telegram.BackButton;
      visibleBackButton.onClick(closeGame);
      visibleBackButton.show();
    }
    const player = new GameAccount(telegram);
    await player.connect();
    if (attempt !== launchNumber || !dialog.open) return;
    if (player.error && (telegram?.initData || player.token || player.error.status !== 401)) {
      throw player.error;
    }
    const url = new URL(entry.href);
    if (player.token) {
      await player.prepareHandoff();
      if (attempt !== launchNumber || !dialog.open) return;
      const ticket = player.takeHandoff();
      if (!ticket) throw new Error('Игра не получила подтверждение входа');
      url.hash = new URLSearchParams({ handoff: ticket }).toString();
    }
    account = player;
    gameLogin.setAvailable(!telegram && !player.token);
    status.hidden = true;
    frame.src = url.href;
    frame.hidden = false;
  } catch {
    if (attempt !== launchNumber || !dialog.open) return;
    status.textContent = 'Не удалось подключить аккаунт к игре. Попробуйте ещё раз.';
    retry.hidden = false;
  }
}

function closeGame() {
  if (dialog.open) dialog.close();
}

entry.addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  if (dialog.open) return;
  dialog.showModal();
  back.focus();
  void launch();
});

back.addEventListener('click', closeGame);
retry.addEventListener('click', () => { void launch(true); });
dialog.addEventListener('close', () => {
  if (dialog.open) return;
  launchNumber++;
  gameLogin.setAvailable(false);
  frame.src = 'about:blank';
  frame.hidden = true;
  if (visibleBackButton) {
    visibleBackButton.offClick(closeGame);
    visibleBackButton.hide();
    visibleBackButton = null;
  }
  refreshAccount();
  account = null;
  entry.focus({ preventScroll: true });
});

window.addEventListener('message', event => {
  if (!dialog.open || event.origin !== location.origin || event.source !== frame.contentWindow) return;
  if (event.data?.type === 'sharim:close-game') closeGame();
  if (event.data?.type === 'sharim:game-finished') refreshAccount();
});

entry.href = entry.dataset.gameUrl;
entry.removeAttribute('aria-disabled');
entry.removeAttribute('tabindex');
