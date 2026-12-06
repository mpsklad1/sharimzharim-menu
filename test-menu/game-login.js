import { MenuAccount } from '/account.js';

export function initGameLogin({ onLogin }) {
  const game = document.querySelector('#game-dialog');
  const toggle = document.createElement('button');
  toggle.id = 'game-login-toggle';
  toggle.type = 'button';
  toggle.textContent = 'Войти по паролю';
  toggle.setAttribute('aria-haspopup', 'dialog');
  toggle.hidden = true;
  game.querySelector('header').append(toggle);

  const panel = document.createElement('dialog');
  panel.id = 'game-login-panel';
  panel.setAttribute('aria-labelledby', 'game-login-title');
  panel.innerHTML = `
    <h2 id="game-login-title">Вход в игру</h2>
    <form id="game-login-form" method="post">
      <label>Логин<input name="login" required maxlength="40" autocomplete="username" autocapitalize="none" spellcheck="false"></label>
      <label>Пароль<input type="password" name="password" required maxlength="128" autocomplete="current-password"></label>
      <p id="game-login-status" role="status"></p>
      <div><button type="submit">Войти</button>
        <button type="button">Вернуться к игре</button></div>
    </form>`;
  game.append(panel);

  const form = panel.querySelector('form');
  const status = panel.querySelector('[role="status"]');
  const submit = form.querySelector('[type="submit"]');
  let visit = 0;

  toggle.addEventListener('click', () => {
    visit++;
    form.reset();
    status.textContent = '';
    submit.disabled = false;
    panel.showModal();
    form.elements.login.focus();
  });
  panel.querySelector('[type="button"]').addEventListener('click', () => panel.close());
  panel.addEventListener('close', () => {
    if (!panel.open) form.reset();
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const currentVisit = visit;
    const account = new MenuAccount(null);
    submit.disabled = true;
    status.textContent = 'Входим…';
    try {
      // The game launcher refreshes the profile and issues its own one-use ticket.
      const { token } = await account.request('/auth/customer/login', 'POST', {
        login: form.elements.login.value.trim(),
        password: form.elements.password.value,
      }, false);
      if (visit !== currentVisit || !panel.open || !game.open) return;
      if (!token) throw new Error('Сессия не получена');
      account.setToken(token);
      panel.close();
      onLogin();
    } catch (error) {
      if (visit !== currentVisit || !panel.open) return;
      status.textContent = error.status === 401
        ? 'Неверный логин или пароль.'
        : error.status === 429 ? 'Слишком много попыток. Попробуйте позже.' : 'Не удалось войти. Попробуйте ещё раз.';
      form.elements.password.focus();
    } finally {
      if (visit === currentVisit) submit.disabled = false;
    }
  });

  return {
    setAvailable(available) {
      toggle.hidden = !available;
      if (!available && panel.open) panel.close();
    },
  };
}
