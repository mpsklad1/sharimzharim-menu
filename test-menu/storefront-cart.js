'use strict';
window.StorefrontCart = (() => {
 const panel = document.createElement('section');
 panel.id = 'sf-order';
 panel.hidden = true;
 panel.setAttribute('role', 'region');
 document.querySelector('main').after(panel);
 let view = '';
 let returnHash = '';
 let returnScroll = 0;
 let origin;
 let draft = {};
 const layers = new Set();

 function element(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
 }
 function button(text, action, cls, label) {
  const node = element('button',text,cls);
  node.type = 'button';
  if (label) node.setAttribute('aria-label',label);
  node.addEventListener('click',action);
  return node;
 }
 function service(name, detail) {
  document.dispatchEvent(new CustomEvent('storefront:' + name,{detail}));
 }
 function popup(title) {
  const sheet = element('dialog',undefined,'sf-order-sheet');
  sheet.setAttribute('aria-label',title);
  const bar = element('div',undefined,'sf-order-sheethead');
  bar.append(element('h2',title),button('×',()=>sheet.close(),'sf-order-x','Закрыть'));
  sheet.append(bar);
  document.body.append(sheet);
  layers.add(sheet);
  sheet.addEventListener('close',()=>{ layers.delete(sheet); sheet.remove(); },{once:true});
  return sheet;
 }
 function totalAmount() {
  return orderTotal().replace(/^Итого\s+/,'');
 }
 function updateRoute(hash, replace=false) {
  if (location.hash !== hash) history[replace ? 'replaceState' : 'pushState']({...history.state, sfOrderFrom:location.hash},'',location.pathname+location.search+hash);
 }
 function showView(name) {
  if (!view) {
   returnHash = ['#checkout','#cart'].includes(location.hash) ? '' : location.hash;
   returnScroll = window.scrollY;
   origin = document.activeElement;
  }
  if (dialog.open) dialog.close();
  if (view !== name) window.scrollTo(0,0);
  view = name;
  panel.hidden = false;
  panel.replaceChildren();
  panel.setAttribute('aria-label',name==='cart'?'Корзина':'Оформление заказа');
  document.body.classList.toggle('sf-cart-open',name==='cart');
  document.body.classList.toggle('sf-checkout-open',name==='checkout');
  updateRoute('#'+name);
 }
 function hide() {
  if (!view) return;
  view = '';
  service('cart-closed',{});
  panel.hidden = true;
  panel.replaceChildren();
  layers.forEach(layer=>layer.close());
  document.body.classList.remove('sf-cart-open','sf-checkout-open');
 }
 function returnToOrigin() {
  hide();
  updateRoute(returnHash,true);
  window.scrollTo(0,returnScroll);
  if (origin?.isConnected) origin.focus({preventScroll:true});
 }
 function openCatalogue() {
  hide();updateRoute('#menu',true);service('open-menu',{});
 }
 function backToCart() {
  if (location.hash === '#checkout' && history.state?.sfOrderFrom === '#cart') history.back();
  else { updateRoute('#cart',true); renderCart(); }
 }
 function navTitle(title, back, clear) {
  const head = element('div',undefined,'sf-order-heading');
  if (back) head.append(button('‹',back,'sf-order-back','Назад в корзину'));
  head.append(element('h1',title));
  if (clear) head.append(button('Очистить',confirmClear,'sf-order-clear'));
  panel.append(head);
 }
 function locationCard() {
  const place = window.StorefrontService?.getLocation?.();
  const card = button('',()=>service('location',{mode:place?.mode||'pickup'}),'sf-order-place');
  const left = element('span', '⌖','sf-order-place-icon');
  const copy=element('span');
  copy.append(element('small',place?.mode==='delivery'?'Доставка':'Заберёте'),element('strong',place?.label||'Выбрать точку'));
  if(place?.address) copy.append(element('small',place.address));
  card.append(left,copy,element('span','›'));
  card.setAttribute('aria-label',(place?.label||'Выбрать точку')+' · Изменить');
  return card;
 }
 function groups() {
  const result = new Map();
  basket.forEach((line,index)=>{
   const p=byId.get(line.id);
   const key=p.choices || p.byPiece ? index : JSON.stringify(line);
   if(!result.has(key)) result.set(key,{line,indices:[],qty:0});
   const row=result.get(key);
   row.indices.push(index);
   row.qty+=line.quantity||1;
  });
  return [...result.values()];
 }
 function photoFor(p) {
  const first=portionVariants(p)[0];
  return document.querySelector('article[data-product="'+CSS.escape(first.id)+'"] img')?.getAttribute('src');
 }
 function photo(p) {
  const url=photoFor(p);
  if(!url) return null;
  const img=element('img');
  img.src=url;img.alt='';img.width=68;img.height=68;
  return img;
 }
 function remove(indices) {
  for(const index of [...indices].sort((a,b)=>b-a)) basket.splice(index,1);
 }
 function renderAfterChange(index, focusLabel, revealFocus=false) {
  if (!basket.length) draft={};
  sync();
  renderCart({focusIndex:index,focusLabel,revealFocus});
 }
 function changeQuantity(entry, amount) {
  const {line,indices}=entry;
  const index=indices[0], p=byId.get(line.id);
  if(p.byPiece && (line.quantity||1)+amount>0)line.quantity=(line.quantity||1)+amount;
  else if(amount>0)basket.splice(indices.at(-1)+1,0,structuredClone(line));
  else remove([indices.at(-1)]);
  renderAfterChange(index,amount>0?'Плюс':'Минус');
 }
 function confirmClear() {
  const sheet=popup('Очистить корзину?');
  sheet.append(element('p','Все выбранные блюда будут удалены.'),
   button('Отмена',()=>sheet.close(),'sf-order-secondary'),
   button('Очистить',()=>{sheet.close();basket.length=0;draft={};renderAfterChange(0);},'sf-order-action'));
  sheet.showModal();
 }
 function item(entry) {
  const {line,indices,qty}=entry, p=byId.get(line.id);
  const row=element('article',undefined,'sf-order-item');
  row.dataset.indices=indices.join(',');
  const img=photo(p);
  if(img)row.append(img);
  const detail=element('div',undefined,'sf-order-item-body');
  const title=element('h3',p.name);title.tabIndex=-1;
  detail.append(title);
  const notes=[
   ...shawarmaNotes(line), ...(p.recipe?burgerNotes(p,line.burgerChanges):[]),
   ...Object.keys(p.choices||{}).flatMap((k,i)=>line.selections[i]?[k+' — '+line.selections[i]]:[]),
   ...(window.Fries?.notes(p,line)||[]), ...(window.StorefrontProduct?.comboNotes?.(line)||[])
  ];
  let serving=p.base||p.size;
  if(p.byPiece)serving=qty+' шт.'+(prices[p.id]===undefined?' · Цена за штуку уточняется':' × '+money(prices[p.id]));
  else if(notes.length && !p.choices){
   serving=p.ingredients || line.friesExtras?.portion?.length
    ? 'Базовая порция · '+p.size : 'Вес зависит от состава';
  }
  detail.append(element('small',serving));
  for(const note of notes)detail.append(element('small',note));
  if(p.recipe||p.ingredients||p.choices||p.byPiece||window.Fries?.supports(p)||portionVariants(p).length>1){
   const label=p.choices?'Изменить набор':p.ingredients||p.recipe?'Соусы и допы':'Изменить';
   if(indices.length>1)detail.append(button('Изменить одну порцию',()=>choose(p,indices[0]),'sf-order-edit'));
   detail.append(button(indices.length>1?'Изменить все ('+qty+')':label,()=>choose(p,indices[0],indices),'sf-order-edit'));
  }
  const foot=element('div',undefined,'sf-order-item-foot');
  if(!p.choices){
   const count=element('div',undefined,'sf-order-quantity');
   count.append(button('−',()=>changeQuantity(entry,-1),'','Минус'),element('output',String(qty)),button('+',()=>changeQuantity(entry,1),'','Плюс'));
   foot.append(count);
  }
  foot.append(element('strong',priceLabel(line,qty)));
  detail.append(foot);
  row.append(detail,button('×',()=>{remove(indices);renderAfterChange(indices[0]);},'sf-order-delete',p.choices?'Удалить набор':'Удалить'));
  return row;
 }
 function recommendations() {
  const block=element('section',undefined,'sf-order-recs');
  block.append(element('h2','Не забыли добавить?'));
  const list=element('div',undefined,'sf-order-tray');
  const inCart=new Set(basket.map(line=>line.id));
  for(const firstId of ['00034','00027','sh-sauce_ketchik','00033']){
   const first=byId.get(firstId);
   if(!first)continue;
   const variants=portionVariants(first);
   const p=inCart.has(firstId) ? variants.find(item=>!inCart.has(item.id)) : first;
   if(!p)continue;
   const id=p.id;
   const price=prices[id]===undefined?'Цена уточняется':money(prices[id]);
   const tile=button('',()=>{
    basket.push({id,selections:[]});
    renderAfterChange(basket.length-1,'Плюс',true);
   },'sf-order-rec','Добавить '+p.name+(variants.length>1?' · '+p.size+' · '+price:''));
   const img=photo(p);if(img)tile.append(img);
   tile.append(element('strong',p.name),element('small',p.size),element('b',price),element('span','+'));
   list.append(tile);
  }
  block.append(list);
  block.hidden=!list.childElementCount;
  return block;
 }
 function amountRow(label,amount) {
  const row=element('div',undefined,'sf-order-amount');
  row.append(element('span',label),element('strong',amount));
  return row;
 }
 // Leave room for the focus outline between the fixed header and checkout button.
 panel.addEventListener('focusin', event => {
  const target = event.target;
  if (!target.matches(':is(.sf-order-item button, .sf-order-rec):focus-visible')) return;
  const bounds = target.getBoundingClientRect();
  const top = (document.querySelector('.sf-header')?.getBoundingClientRect().bottom ?? 0) + 6;
  const bottom = (panel.querySelector('.sf-order-sticky')?.getBoundingClientRect().top ?? innerHeight) - 6;
  if (bounds.top < top) window.scrollBy({top:bounds.top - top, behavior:'instant'});
  else if (bounds.bottom > bottom) window.scrollBy({top:bounds.bottom - bottom, behavior:'instant'});
 });
 function restoreFocus(opts) {
  const rows=[...panel.querySelectorAll('.sf-order-item')];
  const index=opts?.focusIndex;
  let target;
  if(index!==undefined){
   const row=rows.find(r=>r.dataset.indices.split(',').includes(String(index)))||rows.at(-1);
   target=(opts.focusLabel && row?.querySelector('button[aria-label="'+opts.focusLabel+'"]')) || row?.querySelector('h3') || panel.querySelector('.sf-order-action');
  }
  if(!target)return;
  target.focus({preventScroll:true});
  if(opts.revealFocus){
   const rect=target.getBoundingClientRect();
   const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
   if(!target.contains(hit))target.scrollIntoView({block:'center',behavior:'instant'});
  }
 }
 function renderCart(opts={}) {
  showView('cart');
  navTitle('Корзина · '+itemCount(),null,basket.length>0);
  panel.append(locationCard());
  if(!basket.length){
   const empty=element('div',undefined,'sf-order-card sf-order-empty');
   empty.append(element('h2','Корзина пока пуста'),button('Выбрать блюда',openCatalogue,'sf-order-action'));
   panel.append(empty);restoreFocus(opts);return;
  }
  for(const entry of groups())panel.append(item(entry));
  panel.append(recommendations(),amountRow('Товары',totalAmount()));
  const bar=element('div',undefined,'sf-order-sticky');
  const next=button('',renderCheckout,'sf-order-action');
  next.append(element('span','Оформить заказ'),element('span',totalAmount()));
  bar.append(next);panel.append(bar);restoreFocus(opts);
 }
 function details(title,open=false) {
  const box=element('details');box.open=open;
  const summary=element('summary',title);
  summary.setAttribute('role','button');
  box.append(summary);return box;
 }
 function field(tag,label,type,key) {
  const wrap=element('label',label);
  const input=element(tag);
  if(tag==='input')input.type=type;
  input.value=draft[key]||'';
  input.addEventListener('input',()=>draft[key]=input.value);
  wrap.append(input);return wrap;
 }
 function pickupError() {
  if(!draft.date)return {field:'date',message:'Выберите дату самовывоза.'};
  const now=new Date();
  const today=new Date(now);
  today.setHours(0,0,0,0);
  if(new Date(draft.date+'T00:00')<today)return {field:'date',message:'Выберите сегодня или более позднюю дату.'};
  if(!draft.time)return {field:'time',message:'Выберите время самовывоза.'};
  if(new Date(draft.date+'T'+draft.time)<=now)return {field:'time',message:'Выберите время позже текущего.'};
 }
 function schedule() {
  const box=element('section',undefined,'sf-order-card');
  box.append(element('h2','Когда заберёте?'));
  const tabs=element('div',undefined,'sf-order-switch');
  const selection=element('div');
  const notice=element('p');
  notice.id='sf-pickup-error';
  notice.setAttribute('role','alert');
  notice.hidden=true;
  function validate(reveal=false) {
   const issue=draft.timed && pickupError();
   const previous=selection.querySelector('[aria-invalid="true"]');
   const input=issue && selection.querySelector('input[type="'+issue.field+'"]');
   if(previous && previous!==input){
    previous.removeAttribute('aria-invalid');
    previous.removeAttribute('aria-describedby');
   }
   if(!issue){notice.hidden=true;return true;}
   const label=input.closest('label');
   if(label.nextElementSibling!==notice)label.after(notice);
   if(notice.textContent!==issue.message)notice.textContent=issue.message;
   notice.hidden=false;
   input.setAttribute('aria-invalid','true');
   input.setAttribute('aria-describedby',notice.id);
   if(reveal)input.focus({preventScroll:true});
   if(reveal || previous!==input){
    const top=document.querySelector('.sf-header').getBoundingClientRect().bottom+8;
    const bottom=panel.querySelector('.sf-order-sticky').getBoundingClientRect().top-8;
    const start=label.getBoundingClientRect().top-top;
    const end=notice.getBoundingClientRect().bottom-bottom;
    if(start<0)window.scrollBy({top:start,behavior:'instant'});
    else if(end>0)window.scrollBy({top:Math.min(start,end),behavior:'instant'});
   }
   return false;
  }
  selection.addEventListener('input',()=>{if(!notice.hidden)validate();});
  function update(timed){
   draft.timed=timed;
   notice.hidden=true;
   asap.setAttribute('aria-pressed',String(!timed));later.setAttribute('aria-pressed',String(timed));
   selection.replaceChildren();
   if(timed)selection.append(field('input','Дата самовывоза','date','date'),field('input','Время самовывоза','time','time'));
  }
  const asap=button('Как можно скорее',()=>update(false)),later=button('Ко времени',()=>update(true));
  tabs.append(asap,later);box.append(tabs,selection);update(!!draft.timed);
  return {box,validate};
 }
 function showTotal(){
  const sheet=popup('Расчёт заказа');
  sheet.append(amountRow('Товары',totalAmount()),amountRow('Итого',totalAmount()));
  sheet.showModal();
 }
 function checkOrder(){
  const sheet=popup('Проверка заказа');
  const pickupTime=draft.timed
   ? draft.date.split('-').reverse().join('.')+' в '+draft.time
   : 'Как можно скорее';
  const validOrder=basket.length>0 && basket.every(valid);
  sheet.append(element('p',validOrder?'Все обязательные варианты блюд выбраны.':'Проверьте состав корзины.'),
   amountRow('Самовывоз',pickupTime),amountRow('Количество',itemCount()+' шт.'),amountRow('Итого',totalAmount()),
   element('p','Тест завершён. Оплата и отправка на кухню отключены.'),
   button('Вернуться в корзину',()=>{sheet.close();backToCart();},'sf-order-action'));
  sheet.showModal();
 }
 function renderCheckout() {
  if(!basket.length){updateRoute('#cart',true);renderCart();return}
  showView('checkout');navTitle('Оформление заказа',backToCart);
  const pickup=schedule();
  panel.append(locationCard(),pickup.box);
  const loyalty=element('section',undefined,'sf-order-card');
  loyalty.append(element('h2','Бонусы и купоны'),button('Посмотреть в профиле',()=>service('account'),'sf-order-edit'));
  const contact=element('section',undefined,'sf-order-card');
  const comment=details('Комментарий к заказу',!!draft.comment);
  comment.append(field('textarea','Комментарий к заказу','','comment'));
  const phone=details('Телефон',true);
  phone.append(field('input','Имя','text','name'),field('input','Телефон для связи','tel','phone'));
  contact.append(comment,phone);
  const pay=element('section',undefined,'sf-order-card');
  pay.append(element('h2','Оплата'),element('p','Карта или СБП. В тестовой витрине оплата и отправка на кухню отключены.'));
  const bar=element('div',undefined,'sf-order-sticky');
  const terms=element('div',undefined,'sf-order-terms');
  const links=element('span','Для онлайн-заказа будут действовать ');
  links.append(button('условия оферты',()=>service('info',{page:'terms'})),document.createTextNode(' и '),
   button('политика конфиденциальности',()=>service('info',{page:'privacy'})));
  terms.append(links);
  const actions=element('div',undefined,'sf-order-pay-actions');
  actions.append(button('Итого '+totalAmount(),showTotal,'sf-order-total'),
   button('Проверить заказ',()=>{if(pickup.validate(true))checkOrder();},'sf-order-action'));
  bar.append(terms,actions);
  panel.append(loyalty,contact,pay,bar);
 }
 function followRoute(){
  if(view && location.hash==='#'+view)return;
  if(location.hash==='#cart')renderCart();
  else if(location.hash==='#checkout')renderCheckout();
  else if(view)hide();
 }
 window.addEventListener('popstate',followRoute);
 window.addEventListener('hashchange',followRoute);
 document.addEventListener('storefront:navigate',e=>{
  if(view && ['menu','home','promos','notifications','franchise'].includes(e.detail?.page))hide();
 });
 document.addEventListener('storefront:location-changed',()=>{
  if(view==='cart')renderCart(); else if(view==='checkout')renderCheckout();
 });
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||!view||document.querySelector('dialog[open]'))return;
  if(view==='checkout')backToCart();else returnToOrigin();
 });
 document.addEventListener('DOMContentLoaded',followRoute,{once:true});
 return {open:renderCart};
})();
