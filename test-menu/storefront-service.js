(() => {
 'use strict';

 const address = 'Кратово, ул. Бородинская, 2/3';
 const point = {mode: 'pickup', label: 'Бородинская, 2/3', address};
 const bot = 'https://t.me/SharimZharimbot';
 const route = 'https://yandex.ru/maps/?rtext=' + encodeURIComponent('~Московская область, ' + address);
 const map = 'https://yandex.ru/map-widget/v1/?' + new URLSearchParams({text: 'Московская область, ' + address, z: '16', lang: 'ru_RU'});
 const pointKey = 'sharim-pickup-point-v1';
 const skipKey = 'sharim-location-visited-v1';
 let selected = false;
 let seen = false;
 try {
  selected = localStorage.getItem(pointKey) === 'borodinskaya';
  seen = sessionStorage.getItem(skipKey) === 'yes';
 } catch { /* browser storage may be unavailable */ }
 let identity = null;
 const locationValue = () => selected ? {...point} : null;
 const emit = (event, detail) => document.dispatchEvent(new CustomEvent('storefront:' + event, {detail}));
 function rememberVisit() {
  seen = true;
  try { sessionStorage.setItem(skipKey, 'yes'); } catch {}
 }
 function selectPoint() {
  selected = true;
  try { localStorage.setItem(pointKey, 'borodinskaya'); } catch {}
  rememberVisit();
  picker.close();
  if (information.open) information.close();
  emit('location-changed', locationValue());
 }
 const markup = (name, label, body) => {
  const dialog = document.createElement('dialog');
  dialog.className = 'sf-service-dialog sf-service-' + name + '-dialog';
  dialog.setAttribute('aria-label', label);
  dialog.innerHTML = body;
  document.body.append(dialog);
  return dialog;
 };
 const closeButton = '<button type="button" class="sf-service-close" aria-label="Закрыть">×</button>';
 const icons = {
  pickup:'<path d="M3 10l2-6h14l2 6M4 10a2 2 0 004 0 2 2 0 004 0 2 2 0 004 0 2 2 0 004 0m-15 3v7h14v-7"/>',
  delivery:'<circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="m6 16 4-7 4 5h4m-9-5h5l2-4h3"/>',
  nearest:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>'
 };
 const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">' + icons[name] + '</svg>';
 const picker = markup('point', 'Выбор точки', closeButton + `
  <div class="sf-service-map"><iframe title="Кратово на карте" tabindex="-1" loading="lazy" referrerpolicy="no-referrer"></iframe></div>
  <div class="sf-service-sheet">
    <h2></h2>
    <p data-caption></p>
    <div class="sf-service-tabs" role="group" aria-label="Способ получения">
      <button type="button" data-mode="pickup">${icon('pickup')}Самовывоз</button><button type="button" data-mode="delivery">${icon('delivery')}Доставка</button>
    </div>
    <div data-mode-panel="pickup">
      <button type="button" class="sf-service-nearest">${icon('nearest')}Определить ближайшую</button>
      <button type="button" class="sf-service-place" aria-label="Выбрать точку Бородинская, 2/3"><strong>Бородинская, 2/3</strong><span>${address}</span></button>
      <button type="button" class="sf-service-skip">Сначала посмотрю меню</button>
    </div>
    <form data-mode-panel="delivery">
      <label for="sf-service-address">Улица и дом</label><input id="sf-service-address" autocomplete="off" maxlength="200" required>
      <p>Пока доступен самовывоз в Кратово.</p>
      <button class="sf-service-primary" type="submit">Проверить адрес</button>
    </form>
    <p data-feedback role="status" aria-live="polite"></p>
  </div>`);
 function setMode(mode) {
  const pickup = mode === 'pickup';
  picker.querySelector('h2').textContent = pickup ? 'Где заберёте заказ?' : 'Куда привезти?';
  const caption = picker.querySelector('[data-caption]');
  caption.hidden = !pickup;
  caption.textContent = 'Выберите точку самовывоза.';
  for (const button of picker.querySelectorAll('[data-mode]')) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  for (const panel of picker.querySelectorAll('[data-mode-panel]')) panel.hidden = panel.dataset.modePanel !== mode;
  picker.querySelector('[data-feedback]').textContent = '';
 }
 function openPicker(mode) {
  if (!picker.open) {
   picker.querySelector('form').reset();
   const frame = picker.querySelector('iframe');
   if (!frame.hasAttribute('src')) frame.src = map;
  }
  setMode(mode || (selected ? 'pickup' : 'delivery'));
  if (!picker.open) picker.showModal();
 }
 picker.addEventListener('click', event => {
  const b = event.target.closest('button');
  if (!b) return;
  if (b.dataset.mode) setMode(b.dataset.mode);
  else if (b.matches('.sf-service-close, .sf-service-skip')) picker.close();
  else if (b.matches('.sf-service-place')) selectPoint();
  else if (b.matches('.sf-service-nearest')) {
   picker.querySelector('[data-feedback]').textContent = 'В Кратово доступна одна точка — Бородинская, 2/3.';
   picker.querySelector('.sf-service-place').focus();
  }
 });
 picker.querySelector('form').addEventListener('submit', e => {
  e.preventDefault();
  picker.querySelector('[data-feedback]').textContent = 'Доставка пока недоступна. Самовывоз — ' + address + '.';
 });
 picker.addEventListener('close', rememberVisit);

 const information = markup('info', 'Информация', closeButton + '<div class="sf-service-content"></div>');
 const locationCard = `<article class="sf-service-location-card"><h3>Бородинская, 2/3</h3><p>${address}</p>
  <div class="sf-service-actions"><a href="${route}" target="_blank" rel="noopener noreferrer">Маршрут ↗</a><button type="button" data-go="pickup">Выбрать точку</button></div></article>`;
 const infoPages = {
  locations: ['Точки и доставка', `<h3>Наши точки</h3>${locationCard}
    <h3>Куда привезём</h3><p>Сейчас в тестовом меню можно выбрать самовывоз.</p>
    <button type="button" data-go="delivery">Проверить адрес</button>
    <h3>О доставке</h3><details><summary>Как получить заказ?</summary><p>Выберите точку и соберите тестовую корзину. Приём заказов и оплата пока отключены.</p></details>`],
  about: ['О нас', `<p>#ШаримЖарим — шаурма, бургеры и гриль в Кратово.</p><h3>Наша точка</h3>${locationCard}<button type="button" data-go="contacts">Контакты</button>`],
  contacts: ['Контакты', `<h3>#ШаримЖарим в Кратово</h3><p>${address}</p><div class="sf-service-actions"><a href="${route}" target="_blank" rel="noopener noreferrer">Маршрут ↗</a><a href="${bot}" target="_blank" rel="noopener noreferrer">Telegram-бот</a></div>`],
  support: ['Поддержка', `<p>Связаться с командой можно на точке в Кратово.</p>${locationCard}<button type="button" data-go="contacts">Контакты</button>`],
  terms: ['Условия заказа', '<p>Сейчас работает тестовое меню. Оплата и отправка заказа на кухню отключены. Публичная оферта для онлайн-заказов пока не опубликована.</p>'],
  privacy: ['Политика обработки данных', '<p>Документ для онлайн-заказов пока не опубликован. В тестовой корзине можно выбирать блюда без входа в аккаунт.</p><button type="button" data-go="contacts">Контакты</button>']
 };
 function openInfo(key) {
  const page = infoPages[key];
  if (!page) return;
  information.setAttribute('aria-label', page[0]);
  information.querySelector('.sf-service-content').innerHTML = '<button type="button" class="sf-service-back">← В меню</button><h2>' + page[0] + '</h2>' + page[1];
  const back=information.querySelector('.sf-service-back');
  if(profile.open)back.textContent='← Назад';
  if (!information.open) information.showModal();
  back.focus();
 }
 information.addEventListener('click', event => {
  const b = event.target.closest('button');
  if (!b) return;
  if (b.matches('.sf-service-close, .sf-service-back')) {
   if(profile.open && history.state?.accountPanel)backFromAccount();else information.close();
  }
  else if (b.dataset.go === 'pickup' || b.dataset.go === 'delivery') openPicker(b.dataset.go);
  else if (b.dataset.go) {
   if(profile.open)navigateAccount(b.dataset.go);else openInfo(b.dataset.go);
  }
 });
 const profile = markup('account', 'Вход в аккаунт', closeButton + `<div class="sf-service-content">
   <div class="sf-identity-heading"><p>Вход / Регистрация</p><h2>Вход в аккаунт</h2></div>
   <div class="sheet-scroll"></div><div class="sf-legal-links"><button type="button" data-doc="terms">Условия заказа</button><button type="button" data-doc="privacy">Политика обработки данных</button></div>
  </div>`);
 let account;
 let auth;
 let initializing;
 let visit = 0;
 const profileContent = profile.querySelector('.sheet-scroll');
 const safe = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 function updateIdentity() {
  const next=account?.me ? {name: account.me.login || account.me.name || 'Профиль'} : null;
  if(identity?.name===next?.name)return;
  identity=next;
  emit('account-changed', identity ? {...identity} : null);
 }
 async function initializeAccount() {
  if (!initializing) initializing = (async () => {
   const [{MenuAccount}, {createAccountAuth}] = await Promise.all([import('/account.js'), import('/auth-ui.js')]);
   class ProfileAccount extends MenuAccount {
    // Only the game entry point creates a single-use game ticket.
    prepareHandoff() { return Promise.resolve(); }
   }
   account = new ProfileAccount(window.Telegram?.WebApp);
   auth = createAccountAuth({dialog: profile, account, onSignedIn: renderMember, onRefresh: renderMember, onLinked: renderMember});
   await account.connect();
   updateIdentity();
  })().catch(error => { initializing = null; throw error; });
  return initializing;
 }
 async function renderMember() {
  updateIdentity();
  if (!profile.open) return;
  const seq = visit;
  profile.setAttribute('aria-label','Личный кабинет');
  profile.querySelector('.sf-identity-heading').innerHTML='<h2>Личный кабинет</h2>';
  const me = account.me;
  profileContent.innerHTML = `<h3>${safe(identity?.name)}</h3><h3>Мои купоны</h3>`;
  const coupons = me?.coupons?.filter(c => !c.redeemed) || [];
  profileContent.innerHTML += coupons.length ? coupons.map(c=>`<p>${safe(c.code)} · ${safe(c.value)} ₽</p>`).join('') : '<p>Пока нет купонов.</p>';
  profileContent.innerHTML += '<h3>История заказов</h3><div data-orders role="status">Загружаем…</div><button type="button" data-signout>Выйти из аккаунта</button>';
  const ordersRoot = profileContent.querySelector('[data-orders]');
  try {
   const orders = await account.orders();
   if (profile.open && seq === visit && ordersRoot.isConnected) {
    ordersRoot.textContent = '';
    if (!orders.length) ordersRoot.textContent = 'История пока пуста.';
    for (const order of orders) {
     const line = document.createElement('p');
     line.textContent = '№ ' + String(order.id).slice(0, 8).toUpperCase() + ' · ' + new Date(order.created_at).toLocaleDateString('ru-RU');
     ordersRoot.append(line);
    }
   }
  } catch {
   if (ordersRoot.isConnected) ordersRoot.textContent = 'Не удалось загрузить историю.';
   if (!account.token && profile.open && seq === visit) {
    updateIdentity();
    void openAccount();
   }
  }
 }
 async function openAccount() {
  const seq = ++visit;
  if (!profile.open) profile.showModal();
  profile.setAttribute('aria-label','Вход в аккаунт');
  profile.querySelector('.sf-identity-heading').innerHTML = '<p>Вход / Регистрация</p><h2>Вход в аккаунт</h2>';
  profileContent.innerHTML = '<p role="status">Открываем аккаунт…</p>';
  try {
   await initializeAccount();
   if (seq !== visit || !profile.open) return;
   let sessionChanged = false;
   try { sessionChanged = account.token !== localStorage.getItem('sharimzharim-site-token'); } catch {}
   if (sessionChanged || (account.error && account.error.status !== 401)) {
    account.me = null;
    await account.connect();
    updateIdentity();
    if (seq !== visit || !profile.open) return;
    if (account.error && account.error.status !== 401) throw account.error;
   }
   if (account.me) await renderMember();
   else auth.showSignIn();
  } catch {
   if (profile.open && seq === visit) profileContent.innerHTML = '<p role="status">Не удалось подключить аккаунт.</p><button type="button" data-retry>Попробовать снова</button>';
  }
 }
 profile.addEventListener('click', async event => {
  const b = event.target.closest('button');
  if (!b) return;
  if (b.matches('.sf-service-close')) backFromAccount();
  else if (b.dataset.doc) navigateAccount(b.dataset.doc);
  else if (b.hasAttribute('data-retry')) void openAccount();
  else if (b.hasAttribute('data-signout')) {
   b.disabled = true;
   try { await account.signOut(); } catch { /* signOut clears the local session even when disconnected */ }
   updateIdentity();
   if (profile.open) void openAccount();
  }
 });
 profile.addEventListener('close', () => {
  if(profile.open)return;
  visit++;auth?.stop();profileContent.replaceChildren();
 });
 document.addEventListener('storefront:location', e => openPicker(e.detail?.mode));
 let awaitingBack=false;
 function restoreAccount() {
  awaitingBack=false;
  const panel=history.state?.accountPanel;
  if(panel==='profile' || Object.hasOwn(infoPages,panel)){
   if(!profile.open)void openAccount();
   if(panel==='profile'){
    if(information.open)information.close();
   }else openInfo(panel);
  }else if(profile.open){
   if(information.open)information.close();
   profile.close();
  }
 }
 function navigateAccount(panel){
  if(history.state?.accountPanel!==panel)history.pushState({...history.state,accountPanel:panel},'');
  restoreAccount();
 }
 function backFromAccount(){
  if(!awaitingBack){awaitingBack=true;history.back();}
 }
 for(const dialog of [profile,information])dialog.addEventListener('cancel',event=>{
  if(profile.open && history.state?.accountPanel){event.preventDefault();backFromAccount();}
 });
 window.addEventListener('popstate',restoreAccount);
 if(history.state?.accountPanel)document.addEventListener('DOMContentLoaded',restoreAccount,{once:true});
 document.addEventListener('storefront:account',()=>navigateAccount('profile'));
 document.addEventListener('storefront:info', e => openInfo(e.detail?.page));
 window.StorefrontService = { getLocation: locationValue, getAccount: () => identity ? {...identity} : null };
 if (selected) queueMicrotask(() => emit('location-changed', locationValue()));
 let returning = false;
 try { returning = !!localStorage.getItem('sharimzharim-site-token'); } catch {}
 if (returning || window.Telegram?.WebApp?.initData) void initializeAccount().catch(() => {});
 if (!selected && !seen && !history.state?.accountPanel && !location.hash && !location.search && ['/', '/test-menu/', '/test-menu/index.html', '/test-menu/vitrina/', '/test-menu/vitrina/index.html'].includes(location.pathname)) {
  setTimeout(() => { if (!document.querySelector('dialog[open]')) openPicker(); }, 0);
 }
})();
