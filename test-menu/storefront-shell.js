/* Public catalogue and section navigation. The order editor owns product and basket state. */
(() => {
  'use strict';
  const menu = document.querySelector('main');
  const header = document.querySelector('body > header');
  const categories = menu.querySelector('nav[aria-label="Категории меню"]');
  const layout = menu.querySelector('.layout');
  const catalogue = layout.firstElementChild;
  const items = JSON.parse(document.getElementById('products').textContent);
  const rates = JSON.parse(document.getElementById('prices').textContent);
  const byId = new Map(items.map(item => [item.id, item]));
  const combos = items.filter(item => item.group === 'Комбо');
  const game = document.getElementById('game-entry');
  const brand = header.querySelector('.brandmark');
  const basket = document.getElementById('cart');
  const top = header.querySelector('.top');
  const icons = {
    home:'<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/>',
    promos:'<path d="M3 4h9l9 9-8 8-10-10z"/><circle cx="8" cy="8" r="1"/>',
    menu:'<path d="M5 2v7m3-7v7m3-7v7a3 3 0 0 1-6 0m3 3v10M19 2c-4 3-5 8-4 12h4m0-12v20"/>',
    notifications:'<path d="M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20a2 2 0 0 0 4 0"/>',
    account:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    location:'<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.4"/>',
    pickup:'<path d="m3 9 3-6h12l3 6M3 9h18c0 4-5 4-5 0 0 4-4 4-4 0 0 4-4 4-4 0 0 4-5 4-5 0M5 13v8h14v-8"/>',
    delivery:'<circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="m5 17 5-9 5 9H5m4-9h5m-1-4h4l3 13"/>',
    arrow:'<path d="m9 5 7 7-7 7"/>', close:'<path d="m6 6 12 12M6 18 18 6"/>'
  };
  function icon(name) {
    const node=document.createElementNS('http://www.w3.org/2000/svg','svg');
    node.setAttribute('viewBox','0 0 24 24'); node.setAttribute('aria-hidden','true');
    node.setAttribute('class','sf-icon'); node.innerHTML=icons[name]; return node;
  }
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function emit(name, detail) { document.dispatchEvent(new CustomEvent('storefront:' + name, {detail})); }
  function button(label, action, cls) {
    const node = el('button', label, cls); node.type='button'; node.onclick=action; return node;
  }
  function iconLabel(node, name, label) { node.replaceChildren(icon(name), el('span',label)); return node; }
  function link(label, id, cls) {
    const a=el('a',label,cls); a.href='#'+id; a.dataset.sfRoute=id; return a;
  }
  const servicePages = new Set(['locations','about','contacts','support','privacy','terms']);
  function service(name, detail) {
    emit(name,detail);
  }
  function info(label,id) { return button(label,()=>service('info',{page:id}),'sf-text-link'); }
  function gameButton(label='Поймай скидку') {
    const a=el('a',label); a.href='/game/';
    a.onclick=e=>{if(!e.metaKey&&!e.ctrlKey){e.preventDefault();game.click();}};
    return a;
  }
  header.classList.add('sf-header');
  menu.classList.add('sf-menu'); menu.setAttribute('aria-label','Меню');
  const logo=link('','home','sf-brand');
  logo.setAttribute('aria-label','#ШаримЖарим — на главную'); logo.append(brand);
  const headerPoint=button('Выбрать точку',()=>service('location',{}),'sf-header-point');
  const desktopNav=el('nav',undefined,'sf-desktop-nav'); desktopNav.setAttribute('aria-label','Разделы');
  desktopNav.append(link('Начало','home'),link('Акции','promos'),iconLabel(link('Меню','menu'),'menu','Меню'),
    info('Доставка','locations'),info('О нас','about'),link('Франшиза','franchise'));
  const account=iconLabel(button('',()=>service('account',{}),'sf-account'),'account','Войти');
  basket.classList.add('sf-cart-button');
  function showCartCount(count) {
    basket.dataset.count=String(count);
    basket.textContent=count?'Корзина · '+count:'Корзина';
    basket.setAttribute('aria-label','Корзина, '+count);
  }
  showCartCount(0);
  top.replaceChildren(logo,headerPoint,desktopNav,basket,account);
  const locationBar=el('div',undefined,'sf-location-bar'); locationBar.setAttribute('role','region'); locationBar.setAttribute('aria-label','Ваша точка');
  const barLabel=el('span','Выберите способ получения');
  locationBar.append(icon('location'),barLabel,button('Изменить',()=>service('location',{})));
  header.append(locationBar);

  const intro=el('div',undefined,'sf-intro'),titleLine=el('div',undefined,'sf-title-line');
  titleLine.append(el('h1','Меню'),game);
  const method=el('div',undefined,'sf-method'); method.setAttribute('role','group'); method.setAttribute('aria-label','Способ получения');
  const pickup=iconLabel(button('',()=>service('location',{mode:'pickup'})),'pickup','Самовывоз');
  const delivery=iconLabel(button('',()=>service('location',{mode:'delivery'})),'delivery','Доставка');
  method.append(pickup,delivery);
  const point=button('',()=>service('location',{}),'sf-point');
  const address=el('span');
  address.append(el('strong','Бородинская, 2/3'),el('small','Кратово'));
  point.append(icon('pickup'),address,icon('arrow'));
  intro.append(titleLine,method,point); menu.querySelector('.hero').replaceWith(intro);
  function showPoint(location) {
    const mode=location?.mode==='delivery'?'delivery':'pickup';
    pickup.setAttribute('aria-pressed',String(mode==='pickup'));delivery.setAttribute('aria-pressed',String(mode==='delivery'));
    const text=location?.label||'Бородинская, 2/3';
    address.firstChild.textContent=text;
    address.lastChild.textContent=location?.address||'Кратово';
    headerPoint.textContent=location?.label||'Выбрать точку';
    barLabel.textContent=location ? (mode==='delivery'?'Доставка':'Самовывоз')+' · '+text : 'Выберите способ получения';
  }
  showPoint(window.StorefrontService?.getLocation?.());
  document.addEventListener('storefront:location-changed',e=>showPoint(e.detail));

  const sauces=items.filter(product=>product.group==='Соусы');
  if(sauces.length){
    const section=el('section'),grid=el('div',undefined,'grid');
    section.id='g'+catalogue.querySelectorAll(':scope > section').length;
    const category=el('a','Соусы');category.href='#'+section.id;categories.append(category);
    section.append(el('h2','Соусы'),grid);
    for(const sauce of sauces){
      const card=el('article',undefined,'sf-sauce'),body=el('div',undefined,'cardbody');
      card.dataset.product=sauce.id;
      if(sauce.photo){
        const photo=el('div',undefined,'photo'),img=el('img');
        img.src=sauce.photo;img.alt='';img.loading='lazy';
        photo.append(img);card.append(photo);
      }
      const head=el('div',undefined,'cardhead'),actions=el('div',undefined,'actions');
      head.append(el('h3',sauce.name));
      const serving=el('span',sauce.size,'serving');
      serving.append(el('strong',rates[sauce.id]===undefined?'Цена уточняется':rates[sauce.id]+' ₽'));
      const open=el('button','+');open.type='button';open.dataset.open=sauce.id;
      open.setAttribute('aria-label','Выбрать '+sauce.name);
      actions.append(serving,open);body.append(head,actions);card.append(body);grid.append(card);
    }
    catalogue.append(section);
  }
  const sections=[...catalogue.querySelectorAll(':scope > section')];
  const comboSection=sections.find(section=>section.querySelector('h2')?.textContent==='Комбо');
  if (comboSection) {
    catalogue.prepend(comboSection);
    categories.prepend(categories.querySelector('a[href="#'+comboSection.id+'"]'));
  }
  const toolbar=el('div',undefined,'sf-catalog-tools');
  catalogue.prepend(toolbar); toolbar.append(categories);
  const filterRow=el('div',undefined,'sf-filter-row');toolbar.append(filterRow);
  filterRow.setAttribute('aria-label','Фильтры меню');filterRow.setAttribute('role','group');
  const tags = new Set(); let priceMin=null,priceMax=null;
  const tagline=new Map([['popular','🔥 Популярное'],['spicy','🌶 Острая'],['new','✨ Новинка']]);
  const tagButtons=new Map();
  for(const [id,text] of tagline) {
    const toggle=button(text,()=>{tags.has(id)?tags.delete(id):tags.add(id);applyFilters();},'sf-filter');
    toggle.setAttribute('aria-pressed','false');tagButtons.set(id,toggle);filterRow.append(toggle);
  }
  const range=el('form',undefined,'sf-price-filter');
  range.setAttribute('aria-label','Цена');range.append(el('span','Цена'));
  function priceInput(label,hint) {
    const input=el('input');input.type='number';input.step='1';input.min='0';input.placeholder=hint;
    input.setAttribute('aria-label',label);return input;
  }
  const low=priceInput('Минимальная цена','200'),high=priceInput('Максимальная цена','600');
  const applyPrice=el('button','✓');applyPrice.type='submit';applyPrice.setAttribute('aria-label','Применить цену');
  range.append(low,el('span','—'),high,applyPrice);
  range.onsubmit=e=>{e.preventDefault();
    if(low.value&&high.value&&low.valueAsNumber>high.valueAsNumber){high.setCustomValidity('Укажите максимум не меньше минимума');high.reportValidity();return;}
    priceMin=low.value?low.valueAsNumber:null;priceMax=high.value?high.valueAsNumber:null;applyFilters();
  };
  range.oninput=()=>high.setCustomValidity('');
  filterRow.append(range);
  const ingredientPanel=el('div',undefined,'sf-ingredient-panel');ingredientPanel.id='sf-ingredients';ingredientPanel.hidden=true;
  const ingredientsButton=button('Ингредиенты',()=>{ingredientPanel.hidden=!ingredientPanel.hidden;ingredientsButton.setAttribute('aria-expanded',String(!ingredientPanel.hidden));positionFilterNotice();if(!ingredientPanel.hidden)ingredientSearch.focus({preventScroll:true});},'sf-filter');
  ingredientsButton.setAttribute('aria-label','Ингредиенты');ingredientsButton.setAttribute('aria-controls',ingredientPanel.id);ingredientsButton.setAttribute('aria-expanded','false');filterRow.append(ingredientsButton);
  const clear=button('Сбросить всё',resetFilters,'sf-reset');filterRow.append(clear);clear.hidden=true;
  const ingredientSearch=el('input');ingredientSearch.type='search';ingredientSearch.placeholder='Найти ингредиент';ingredientSearch.setAttribute('aria-label','Найти ингредиент');
  const chips=el('div',undefined,'sf-ingredient-chips');ingredientPanel.append(ingredientSearch,chips);toolbar.append(ingredientPanel);
  const pairs=[['Лаваш','лаваш'],['Курица','кури'],['Говядина','говя'],['Шампиньоны','шампиньон'],['Томат','томат'],['Огурец','огур'],['Чеддер','чеддер'],['Халапеньо','халапень'],['Клюква','клюкв'],['Облепиха','облепих']];
  const ingredientChips=new Map();
  for(const [title,stem] of pairs){
    const chip=button(title,()=>{ingredientSearch.value=title;applyFilters();},'sf-filter');
    chip.setAttribute('aria-pressed','false');chips.append(chip);
    ingredientChips.set(title.toLowerCase(),{chip,stem});
  }
  ingredientSearch.oninput=applyFilters;
  const noMatches=el('div',undefined,'sf-empty-results');
  const noMatchesMessage=el('strong','По этим фильтрам ничего не найдено');
  noMatches.setAttribute('role','status');
  noMatches.append(noMatchesMessage,button('Сбросить фильтры',resetFilters));
  noMatches.hidden=true;toolbar.after(noMatches);
  function positionFilterNotice(){
    const anchor=!ingredientPanel.hidden && ingredientSearch.value.trim() ? ingredientSearch : toolbar;
    if(anchor.nextElementSibling!==noMatches)anchor.after(noMatches);
  }

  const searchable=text=>text.toLowerCase().replaceAll('ё','е');
  const records=[...catalogue.querySelectorAll('article[data-product]')].map(card=>{
    const p=byId.get(card.dataset.product);
    const variants=items.filter(other=>other.name===p.name&&other.group===p.group);
    const text=searchable([p.name,p.desc,p.base,card.querySelector('.cardbody p')?.textContent].filter(Boolean).join(' '));
    const open=card.querySelector('[data-open]');
    open.replaceChildren(document.createTextNode(p.group==='Комбо'?'Собрать набор':'+'));
    open.classList.toggle('sf-build',p.group==='Комбо');
    card.addEventListener('click',event=>{
      if(event.target.closest('button,a'))return;
      event.stopPropagation();open.click();
    });
    return {card,p,text,known:variants.map(v=>rates[v.id]).filter(Number.isFinite)};
  });
  // Recipe labels are available after the product editor and menu data load.
  document.addEventListener('DOMContentLoaded',()=>{
    for(const record of records){
      const names=window.StorefrontProduct?.ingredientNames?.(record.p) || Object.keys(record.p.ingredients||{});
      record.text+=' '+searchable(names.join(' '));
    }
    if(ingredientSearch.value.trim())applyFilters();
  },{once:true});
  function applyFilters(){
    const query=searchable(ingredientSearch.value.trim());
    const term=ingredientChips.get(query)?.stem||query;
    const applied=Boolean(query)||tags.size>0||priceMin!==null||priceMax!==null;
    menu.classList.toggle('sf-filtering',applied);
    let count=0;
    for(const {card,p,text,known} of records){
      const filterTag=id=>id==='spicy' ? /халапень|шрирач|чили|остр[а-яё]+ соус|соус остр/.test(text) : p.tags?.includes(id);
      const matches=[...tags].every(filterTag)&&text.includes(term)&&
        ((priceMin===null&&priceMax===null)||known.some(value=>(priceMin===null||value>=priceMin)&&(priceMax===null||value<=priceMax)));
      card.hidden=!matches;if(matches) count++;
    }
    for(const section of sections){section.hidden=!section.querySelector('article:not([hidden])');}
    for(const [id,b] of tagButtons)b.setAttribute('aria-pressed',String(tags.has(id)));
    for(const [title,{chip}] of ingredientChips)chip.setAttribute('aria-pressed',String(title===query));
    const missing=[['popular','Популярное'],['new','Новинка']].filter(([id])=>tags.has(id)&&!records.some(({p})=>p.tags?.includes(id)));
    let message='По этим фильтрам ничего не найдено';
    if(query && !tags.size && priceMin===null && priceMax===null)message='Блюда с таким ингредиентом не найдены';
    if(missing.length)message='В меню пока нет блюд с отметкой '+missing.map(([,label])=>'«'+label+'»').join(' или ')+'.';
    positionFilterNotice();
    noMatchesMessage.textContent=message;
    clear.hidden=!applied;noMatches.hidden=!!count;emit('filters-changed',{});
  }
  function resetFilters(event){
    const returnToSearch=event && (!ingredientPanel.hidden || ingredientSearch.value.trim());
    tags.clear();priceMin=priceMax=null;low.value=high.value=ingredientSearch.value='';high.setCustomValidity('');
    ingredientPanel.hidden=true;ingredientsButton.setAttribute('aria-expanded','false');
    applyFilters();
    if(returnToSearch)ingredientsButton.focus({preventScroll:true});
  }
  categories.addEventListener('click',e=>{if(e.target.closest('a'))resetFilters();});
  if(comboSection){
    const grid=comboSection.querySelector('.grid'),controls=el('div',undefined,'sf-rail-actions');
    const scrollRail=direction=>grid.scrollBy({left:direction*Math.max(210,grid.clientWidth*.75),behavior:'smooth'});
    for(const [name,arrow,dir] of [['Предыдущие комбо','←',-1],['Следующие комбо','→',1]]){
      const b=button(arrow,()=>scrollRail(dir));b.setAttribute('aria-label',name);controls.append(b);
    }
    const toggle=button('Все комбо',()=>{const expanded=comboSection.classList.toggle('sf-expanded');toggle.setAttribute('aria-expanded',String(expanded));toggle.textContent=expanded?'Свернуть':'Все комбо';controls.hidden=expanded;},'sf-all-combos');
    toggle.setAttribute('aria-expanded','false');
    const introTile=button('',()=>{toggle.click();toggle.focus();},'sf-rail-intro');
    introTile.setAttribute('aria-label','Посмотреть все комбо');
    const collage=el('span',undefined,'sf-rail-collage');collage.setAttribute('aria-hidden','true');
    for(const image of Array.from(grid.querySelectorAll('img')).slice(0,4)){const copy=image.cloneNode(false);copy.alt='';collage.append(copy);}
    introTile.append(collage,el('strong','Все комбо'),el('span','Листайте вбок, чтобы посмотреть'));grid.prepend(introTile);
    const heading=el('div',undefined,'sf-section-head');comboSection.prepend(heading);heading.append(comboSection.querySelector('h2'),toggle,controls);comboSection.classList.add('sf-combos');
  }

  const pageView=el('main',undefined,'sf-content-view');pageView.hidden=true;menu.after(pageView);
  const drawer=el('dialog',undefined,'sf-drawer');drawer.setAttribute('aria-label','Меню сайта');
  const drawerHeading=el('div',undefined,'sf-section-head');
  const closeDrawer=button('×',()=>drawer.close());closeDrawer.setAttribute('aria-label','Закрыть меню');
  drawerHeading.append(el('h2','Меню сайта'),closeDrawer);
  const drawerNav=el('nav');drawerNav.setAttribute('aria-label','Главное меню');
  drawerNav.append(button('Корзина',()=>basket.click()),link('Меню','menu'),link('Акции','promos'),
    info('Доставка и точки','locations'),info('О нас','about'),info('Контакты','contacts'),info('Написать в поддержку','support'));
  const telegram=el('a','Telegram-бот');telegram.href='https://t.me/SharimZharimbot';telegram.target='_blank';telegram.rel='noopener noreferrer';
  drawer.append(drawerHeading,button('Профиль',()=>service('account',{})),drawerNav,telegram);
  drawer.addEventListener('click',e=>{if(e.target.closest('button,a')&&e.target!==closeDrawer)drawer.close();},true);
  drawer.addEventListener('click',e=>{if(e.target===drawer&&!e.target.closest('button,a')&&
    (e.clientX<drawer.getBoundingClientRect().left||e.clientX>drawer.getBoundingClientRect().right||
    e.clientY<drawer.getBoundingClientRect().top||e.clientY>drawer.getBoundingClientRect().bottom))drawer.close();});
  document.body.append(drawer);
  const footer=el('footer',undefined,'sf-footer');
  const footerGrid=el('div',undefined,'sf-footer-grid');
  const footCol=(name,children)=>{const col=el('div');col.append(el('h3',name),...children);return col;};
  footerGrid.append(footCol('#ШаримЖарим',[el('p','Шаурма, бургеры и курица гриль в Кратово.'),gameButton()]),
    footCol('Меню',[button('Меню сайта',()=>drawer.showModal(),'sf-text-link'),link('Все блюда','menu'),link('Акции','promos'),info('Доставка и точки','locations'),info('О нас','about'),link('Франшиза','franchise')]),
    footCol('Наша точка',[info('Кратово, ул. Бородинская, 2/3','locations'),info('Контакты','contacts'),info('Написать в поддержку','support')]),
    footCol('Документы',[info('Конфиденциальность','privacy'),info('Условия заказа','terms'),button('Настройки хранения данных',()=>showStorageInfo(),'sf-text-link')]));
  footer.append(footerGrid);pageView.after(footer);
  const stores=el('section',undefined,'sf-stores');
  stores.append(el('h2','Наши точки'),info('Кратово, ул. Бородинская, 2/3','locations'),info('Все точки и зоны доставки','locations'));
  menu.append(stores);
  const dock=el('nav',undefined,'sf-dock');dock.setAttribute('aria-label','Разделы');
  for(const [id,label] of [['home','Начало'],['promos','Акции'],['menu','Меню'],['notifications','Уведомления'],['account','Профиль']]){
    const navItem=iconLabel(link(label,id),'account'===id?'account':id,label);dock.append(navItem);
  }
  document.body.append(dock);

  const cookie=el('aside',undefined,'sf-cookie');cookie.setAttribute('aria-label','Хранение данных');
  const description=el('p','Корзина сохраняется в этом браузере. ');
  description.append(button('Подробнее',()=>showStorageInfo(),'sf-text-link'));
  const dismiss=()=>{cookie.hidden=true;try{localStorage.setItem('sharim-storage-notice','closed');}catch{}};
  const close=button('×',dismiss,'sf-cookie-close');close.setAttribute('aria-label','Закрыть уведомление');
  cookie.append(description,button('Принять',dismiss),close);document.body.append(cookie);
  try{cookie.hidden=localStorage.getItem('sharim-storage-notice')==='closed';}catch{}
  function showStorageInfo(){service('info',{page:'privacy'});}

  function comboCards({wholeCardLink=false}={}){
    const list=el('div',undefined,'sf-offer-grid');
    for(const p of combos){
      const source=records.find(r=>r.p.id===p.id)?.card;if(!source)continue;
      const card=el('article'),photo=source.querySelector('img')?.cloneNode(true);
      const body=el('div');
      body.append(el('h3',p.name),el('p',p.base||p.size),el('strong',rates[p.id]===undefined?'Цена уточняется':rates[p.id]+' ₽'));
      let content=card;
      if(wholeCardLink){
        content=el('a',undefined,'sf-home-combo');
        content.href=location.pathname+'?set='+encodeURIComponent(p.id);
        content.setAttribute('aria-label','Собрать набор «'+p.name+'»');
        content.dataset.homeSet=p.id;
        content.onclick=event=>{
          if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
          event.preventDefault();
          history.pushState({homeSet:p.id,homeTop:window.scrollY},'',content.href);
          restore();
        };
        card.append(content);
        body.append(el('span','Собрать набор','sf-home-combo-cta'));
      }else{
        body.append(button('Собрать набор',()=>{route('menu');source.querySelector('[data-open]').click();}));
      }
      if(photo)content.append(photo);
      content.append(body);list.append(card);
    }
    return list;
  }
  function homeView(){
    const hero=el('div',undefined,'sf-home-hero');hero.append(el('p','#ШаримЖарим · Кратово'),el('h1','Шаурма и гриль'),link('Перейти в меню','menu'));
    const featured=records.find(r=>r.p.name==='Полкило Куриная');
    if(featured)hero.append(button(featured.p.name+(Number.isFinite(rates[featured.p.id])?' · '+rates[featured.p.id]+' ₽':''),()=>{route('menu');featured.card.querySelector('[data-open]').click();},'sf-featured-dish'));
    const games=el('div',undefined,'sf-home-game');games.append(el('div','Поймай скидку'),gameButton('Открыть игру'));
    const profile=el('section',undefined,'sf-account-card');profile.append(el('h2',userAccount?.name||'Ваш профиль'),button(userAccount?'Открыть профиль':'Войти',()=>service('account',{})));
    const head=el('div',undefined,'sf-section-head');head.append(el('h2','Акции'),link('Все акции','promos'));
    const tabs=el('div',undefined,'sf-promo-tabs'),panel=el('div');
    tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Тип акций');panel.setAttribute('role','tabpanel');panel.id='sf-promo-panel';
    const options=['Актуальные','Специальные'];
    function chooseTab(i){
      Array.from(tabs.children).forEach((node,k)=>{node.setAttribute('aria-selected',String(k===i));node.tabIndex=k===i?0:-1;});
      panel.setAttribute('aria-labelledby','sf-promo-tab-'+i);
      panel.replaceChildren(i===0?comboCards({wholeCardLink:true}):gameButton('Поймай скидку — открыть игру'));
    }
    options.forEach((title,i)=>{
      const tab=button(title,()=>chooseTab(i));
      tab.id='sf-promo-tab-'+i;tab.setAttribute('role','tab');tab.setAttribute('aria-controls',panel.id);tabs.append(tab);
      tab.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
        e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?1:1-i;chooseTab(next);tabs.children[next].focus();};
    });
    chooseTab(0);pageView.append(hero,games,profile,head,tabs,panel);
  }
  function promoView(){
    const promo=el('div',undefined,'sf-account-card');promo.append(el('h2','Промокод'));
    const input=el('input');input.disabled=true;input.placeholder='Введите промокод';input.setAttribute('aria-label','Промокод');
    const apply=el('button','Применить');apply.disabled=true;
    promo.append(input,apply,el('p','В тестовом меню промокоды пока недоступны.'));
    pageView.append(el('h1','Акции'),promo,el('h2','Актуальные'),comboCards(),el('h2','Специальные'),gameButton('Поймай скидку — открыть игру'));
  }
  let currentView='',userAccount=window.StorefrontService?.getAccount?.()||null;
  function show(id){
    currentView=id;
    menu.hidden=id!=='menu';pageView.replaceChildren();pageView.hidden=id==='menu';
    if(id==='home')homeView();
    if(id==='promos')promoView();
    if(id==='notifications'){
      pageView.append(el('h1','Уведомления'));
      const box=el('section',undefined,'sf-account-card');
      box.append(el('h2',userAccount?'Ваши уведомления':'Войдите, чтобы видеть уведомления'));
      if(userAccount)box.append(el('p','Уведомления тестового меню пока не подключены.'));
      box.append(button(userAccount?'Открыть профиль':'Войти',()=>service('account',{})));pageView.append(box);
    }
    if(id==='franchise'){
      pageView.append(el('h1','Франшиза'),el('p','Условия франшизы пока не опубликованы.'),info('Контакты','contacts'));
    }
    for(const a of [...desktopNav.querySelectorAll('a'),...dock.querySelectorAll('a')]){
      if(a.dataset.sfRoute===id)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
    }
    document.body.dataset.sfView=id;
    header.classList.toggle('sf-catalog-header',id==='menu');
  }
  const screens=new Set(['home','menu','promos','notifications','franchise']);
  function route(id,write=true){
    if(id==='account'){service('account',{});return;}
    if(servicePages.has(id)){service('info',{page:id});return;}
    if(!screens.has(id))return;
    emit('navigate',{page:id});if(write&&location.hash!=='#'+id)history.pushState(null,'','#'+id);
    show(id);window.scrollTo(0,0);
  }
  document.addEventListener('click',event=>{
    const a=event.target.closest('a[data-sf-route]');
    if(!a||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();route(a.dataset.sfRoute);
  });
  const editor=document.getElementById('title').closest('dialog');
  let activeSet=null,homeOffer=null;
  function restore(){
    const hash=location.hash.slice(1);
    const launch=new URLSearchParams(hash);
    const allowSet=!hash||launch.has('tgWebAppData')||launch.has('tgWebAppVersion');
    const id=allowSet?new URLSearchParams(location.search).get('set'):null;
    const target=id && combos.some(p=>p.id===id) ? records.find(r=>r.p.id===id) : null;
    if(activeSet && activeSet!==target?.p.id){
      activeSet=null;
      if(editor.open)editor.close();
    }
    if(target){
      if(activeSet===id && editor.open)return;
      if(history.state?.homeSet===id)homeOffer={id,top:history.state.homeTop||0};
      route('menu',false);
      activeSet=id;
      target.card.querySelector('[data-open]').click();
      return;
    }
    if(screens.has(hash) && currentView!==hash)route(hash,false);
    else if((!hash||/^g\d+$/.test(hash))&&currentView!=='menu')show('menu');
    if(hash==='home' && homeOffer){
      const source=pageView.querySelector('[data-home-set="'+CSS.escape(homeOffer.id)+'"]');
      window.scrollTo(0,homeOffer.top);
      source?.focus({preventScroll:true});
      homeOffer=null;
    }
  }
  editor.addEventListener('close',()=>{
    if(!activeSet || editor.open)return;
    const id=activeSet;
    activeSet=null;
    const url=new URL(location.href);
    if(url.searchParams.get('set')!==id)return;
    if(history.state?.homeSet===id && homeOffer){history.back();return;}
    url.searchParams.delete('set');
    history.replaceState(history.state,'',url);
  });
  show(screens.has(location.hash.slice(1))?location.hash.slice(1):'menu');
  document.addEventListener('storefront:open-menu',()=>route('menu',false));
  document.addEventListener('DOMContentLoaded',restore,{once:true});
  function closeCatalogEditor(){
    // Linked sets and basket edits have their own return paths.
    if(editor.open && !activeSet && !document.body.matches('.sf-cart-open,.sf-checkout-open'))editor.close();
  }
  window.addEventListener('popstate',()=>{
    closeCatalogEditor();
    restore();
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted)closeCatalogEditor();
  });
  window.addEventListener('hashchange',restore);
  document.addEventListener('storefront:account-changed',e=>{
    userAccount=e.detail;account.lastElementChild.textContent=userAccount?.name||'Войти';
    if(currentView==='home'||currentView==='notifications')show(currentView);
  });
  document.addEventListener('storefront:cart-updated',e=>{
    showCartCount(e.detail?.count||0);
  });
})();
