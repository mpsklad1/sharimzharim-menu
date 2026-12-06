'use strict';
const products=JSON.parse(document.querySelector('#products').textContent);
const byId=new Map(products.map(p=>[p.id,p]));
const key='sharim-test-menu-1', dialog=document.querySelector('dialog'), body=document.querySelector('#body');
let basket=[];
const prices = JSON.parse(document.querySelector('#prices').textContent);
const money = value => new Intl.NumberFormat('ru-RU').format(value) + ' ₽';

function toppingPriceHint(id) {
 const price = prices[id];
 if (price === undefined) return 'Доплата уточняется';
 return price === 0 ? 'Без доплаты' : '+' + money(price);
}

const shawarmaOptions = JSON.parse(document.querySelector('#shawarma-options')?.textContent || '[]');
const optionNames = new Map(shawarmaOptions.map(option => [option.id, option.name]));

function validShawarma(product, line) {
 function allowed(values, accepts) {
  return values === undefined || (product.ingredients && Array.isArray(values) &&
   new Set(values).size === values.length && values.every(accepts));
 }
 return allowed(line.removed, name => typeof name === 'string' && Object.hasOwn(product.ingredients,name)) &&
  allowed(line.addons, id => optionNames.has(id));
}
function shawarmaNotes(line) {
 return [...(line.removed || []).map(name => 'Без ингредиента — ' + name),
  ...(line.addons || []).map(id => 'Добавить внутрь — ' + optionNames.get(id))];
}
function shawarmaEditor(form, product, sizeSelect, initial) {
 const removed = new Set(initial?.removed), addons = new Set(initial?.addons);
 function group(title) {
  const box = el('fieldset','');
  box.className = 'shaw-options';
  box.append(el('legend',title));
  form.append(box);
  return box;
 }
 function choice(box, name, description, checked, change) {
  const label = el('label',''), input = document.createElement('input'), detail = el('small',description);
  input.type = 'checkbox';
  input.checked = checked;
  input.onchange = () => change(input.checked);
  label.append(input,el('span',name),detail);
  box.append(label);
 }
 const recipe = group('Что оставить в шаурме');
 function renderRecipe() {
  recipe.querySelectorAll('label').forEach(label => label.remove());
  const ingredients = byId.get(sizeSelect?.value || product.id).ingredients;
  for (const name of removed) if (!Object.hasOwn(ingredients,name)) removed.delete(name);
  for (const [name, grams] of Object.entries(ingredients)) {
   choice(recipe,name,grams == null ? '' : grams + ' г',!removed.has(name),keep => keep ? removed.delete(name) : removed.add(name));
  }
 }
 renderRecipe();
 sizeSelect?.addEventListener('change',renderRecipe);
 for (const [title,sauce] of [['Добавить внутрь',false],['Соус внутрь',true]]) {
  const box = group(title);
  for (const option of shawarmaOptions.filter(option => option.sauce === sauce)) {
   choice(box,option.name,option.grams + ' г · +' + money(prices[option.id]),addons.has(option.id),
    selected => selected ? addons.add(option.id) : addons.delete(option.id));
  }
 }
 return line => {
  if (removed.size) line.removed = [...removed].sort();
  if (addons.size) line.addons = [...addons].sort();
 };
}

function linePrice(line) {
 const product = byId.get(line.id);
 const base = prices[line.id];
 let extras = 0, pending = false;
 function charge(id, qty) {
  if (prices[id] === undefined) pending = true;
  else extras += prices[id] * qty;
 }
 for (const [id, qty] of Object.entries(line.burgerChanges || {})) {
  const added = qty - (product.recipe?.[id] || 0);
  if (added > 0) charge(id, added);
 }
 for (const id of line.addons || []) charge(id, 1);
 for (const part of line.comboParts || []) {
  for (const id of part?.addons || []) charge(id, 1);
 }
 for (const sauces of Object.values(line.comboSauces || {})) {
  for (const id of sauces) charge(id, 1);
 }
 for (const selected of Object.values(line.friesExtras || {})) {
  for (const id of selected) charge(id, 1);
 }
 for (const [i, slot] of Object.keys(product.choices || {}).entries()) {
  if (!product.choices[slot].required && line.selections[i]) {
   const side = products.find(item => item.name + ' · ' + item.size === line.selections[i]);
   charge('extraSide:' + side?.id, 1);
  }
 }
 const total = base === undefined || pending ? null : base + extras;
 return {base, extras, pending, total};
}
function priceLabel(line, quantity = line.quantity || 1) {
 const {base, extras, pending, total} = linePrice(line);
 if (total !== null) return money(total * quantity);
 const parts = [base === undefined ? 'Цена блюда уточняется' : 'Блюдо ' + money(base * quantity)];
 if (extras) parts.push('добавки +' + money(extras * quantity));
 if (pending) parts.push('доплата уточняется');
 return parts.join(' · ');
}
function orderTotal() {
 let sum = 0;
 for (const line of basket) {
  const {total} = linePrice(line);
  if (total === null) return 'Сумма заказа уточняется';
  sum += total * (line.quantity || 1);
 }
 return 'Итого ' + money(sum);
}

const burgerGroups = [
 ['Мясо, сыр и яйцо', [
  ['patty', 'Говяжья котлета'], ['cheddar', 'Чеддер', '20 г'], ['beefBacon', 'Говяжий бекон'],
  ['dorBlue', 'Сыр дорблю'], ['egg', 'Яйцо']
 ]],
 ['Овощи и грибы', [
  ['onion', 'Репчатый лук'], ['grilledOnion', 'Лук на гриле'], ['pickle', 'Маринованный огурец', '22 г'],
  ['cucumber', 'Свежий огурец', '30 г'], ['tomato', 'Томат', '40 г'], ['lettuce', 'Листовой салат', '10 г'],
  ['jalapeno', 'Перец халапеньо'], ['mushrooms', 'Грибное рагу']
 ]],
 ['Соусы', [
  ['cocktail', 'Коктейльный соус'], ['cheeseSauce', 'Сырный соус'], ['bbq', 'Копчёный барбекю'],
  ['chili', 'Соус чили'], ['sriracha', 'Соус шрирача'], ['jalapenoSauce', 'Соус халапеньо'], ['blueCheese', 'Соус блю чиз']
 ].map(([id, name]) => [id, name, '15 г'])]
];
const burgerOptions = new Map(burgerGroups.flatMap(([, options]) => options.map(([id, name]) => [id, name])));
function maxPortions(id, base) {
 return base + (id === 'patty' ? 1 : 2);
}
function validBurgerChanges(p, changes) {
 if (changes === undefined) return true;
 if (!p.recipe || !changes || typeof changes !== 'object' || Array.isArray(changes)) return false;
 return Object.entries(changes).every(([id, qty]) => burgerOptions.has(id) && Number.isInteger(qty) &&
  qty >= 0 && qty <= maxPortions(id, p.recipe[id] || 0));
}
function burgerNotes(p, changes = {}) {
 const notes = [];
 for (const [id, name] of burgerOptions) {
  if (!Object.hasOwn(changes, id)) continue;
  const qty = changes[id], base = p.recipe[id] || 0, diff = qty - base;
  if (diff > 0) notes.push(name + ' +' + diff + ' (всего ' + qty + ')');
  if (diff < 0) notes.push(name + (qty === 0 ? ' — убрать' : ' −' + Math.abs(diff) + ' (осталось ' + qty + ')'));
 }
 return notes;
}
function burgerEditor(form, recipe, changes) {
 const hint = el('p', 'Указано количество порций в бургере. Меняйте его кнопками − и +.');
 hint.className = 'modifier-hint';
 form.append(hint);
 for (const [section, options] of burgerGroups) {
  const group = document.createElement('details');
  group.className = 'modifiers';
  group.open = section === burgerGroups[0][0];
  group.append(el('summary', section));
  for (const [id, name, portion] of options) {
   const base = recipe[id] || 0;
   const row = el('div', ''), label = el('span', name), controls = el('div', '');
   row.className = 'modifier-row';
   controls.className = 'portion-controls';
   const rate = prices[id] === undefined ? 'Цена доп. порции уточняется' : '+' + money(prices[id]) + ' за доп. порцию';
   label.append(el('small', [portion, rate].filter(Boolean).join(' · ')));
   const less = el('button', '−'), more = el('button', '+'), count = el('output', '');
   less.type = more.type = 'button';
   less.setAttribute('aria-label', 'Убрать — ' + name);
   more.setAttribute('aria-label', 'Добавить — ' + name);
   count.setAttribute('aria-label', 'Порций — ' + name);
   function render(qty) {
    count.value = String(qty);
    less.disabled = qty === 0;
    more.disabled = qty === maxPortions(id, base);
    row.classList.toggle('changed', qty !== base);
   }
   function change(step) {
    const qty = (changes[id] ?? base) + step;
    if (qty === base) delete changes[id];
    else changes[id] = qty;
    render(qty);
   }
   less.onclick = () => change(-1);
   more.onclick = () => change(1);
   render(changes[id] ?? base);
   controls.append(less, count, more);
   row.append(label, controls);
   group.append(row);
  }
  form.append(group);
 }
}

// Recommendations are ordinary catalogue variants; their quantities apply to this addition only.
function recommendationProducts(main) {
 const groups = main.group === 'Гарниры' ? ['Напитки'] : ['Гарниры', 'Напитки'];
 return products.filter(item => groups.includes(item.group) && item.name !== main.name);
}
function recommendationEditor(form, items, title = 'С этим берут') {
 const quantities = new Map();
 const section = document.createElement('details');
 section.className = 'recommendations';
 section.append(el('summary', title));
 for (const item of items) {
  const name = item.name + ' · ' + item.size;
  const row = el('div', ''), label = el('span', name), controls = el('div', '');
  row.className = 'recommendation-row';
  label.className = 'recommendation-name';
  label.append(el('small', prices[item.id] === undefined ? 'Цена уточняется' : money(prices[item.id])));
  controls.className = 'portion-controls';
  const less = el('button', '−'), more = el('button', '+'), count = el('output', '0');
  less.type = more.type = 'button';
  less.setAttribute('aria-label', 'Убрать порцию — ' + name);
  more.setAttribute('aria-label', 'Добавить порцию — ' + name);
  count.setAttribute('aria-label', 'Порций — ' + name);
  less.disabled = true;
  function adjust(step) {
   const qty = (quantities.get(item.id) || 0) + step;
   if (qty > 0) quantities.set(item.id, qty);
   else quantities.delete(item.id);
   count.value = String(qty);
   less.disabled = qty === 0;
   row.classList.toggle('changed', qty > 0);
  }
  less.onclick = () => adjust(-1);
  more.onclick = () => adjust(1);
  controls.append(less, count, more);
  const firstVariant = products.find(p => p.group === item.group && p.name === item.name);
  const original = document.querySelector(`[data-product="${CSS.escape(firstVariant.id)}"] img`);
  if (original) {
   const photo = document.createElement('img');
   photo.className = 'recommendation-photo';
   photo.src = original.getAttribute('src');
   photo.alt = '';
   photo.width = photo.height = 48;
   row.append(photo);
  }
  row.append(label, controls);
  section.append(row);
 }
 form.append(section);
 return quantities;
}
function itemCount() {
 return basket.reduce((count, line) => count + (line.quantity || 1), 0);
}
function valid(line){
 const p=byId.get(line?.id);
 if(!p || !Array.isArray(line.selections) || !validShawarma(p,line) || !validBurgerChanges(p,line.burgerChanges))return false;
 if (line.quantity !== undefined && (!p.byPiece || !Number.isSafeInteger(line.quantity) || line.quantity < 1)) return false;
 if ((line.comboParts !== undefined || line.comboSauces !== undefined) && !window.StorefrontProduct?.validParts(p, line)) return false;
 if (window.Fries && !Fries.valid(p,line)) return false;
 const slots=Object.entries(p.choices||{});
 return slots.length===line.selections.length && slots.every(([,s],i)=>s.values.includes(line.selections[i])||(!s.required && line.selections[i]===''));
}
try{const saved=JSON.parse(localStorage.getItem(key));if(Array.isArray(saved))basket=saved.filter(valid)}catch{}
function sync(){
 const summary=document.querySelector('#summary');summary.replaceChildren();
 if(!basket.length)summary.append(el('p','Выберите блюдо в меню.'));
 const counts = new Map();
 for (const line of basket) {
  const p = byId.get(line.id);
  const burger = p.recipe ? burgerNotes(p, line.burgerChanges) : [];
  const choiceNotes = Object.keys(p.choices || {}).flatMap((slot,i) => line.selections[i] ? [slot + ' — ' + line.selections[i]] : []);
  const notes = [...shawarmaNotes(line), ...(window.StorefrontProduct?.comboNotes?.(line) || []), ...burger, ...choiceNotes, ...(window.Fries ? Fries.notes(p,line) : [])];
  const label = [p.name + ' · ' + (burger.length ? 'Вес зависит от состава' : p.size), ...notes].join(' · ');
  const group = counts.get(label) || {count: 0, line};
  group.count += line.quantity || 1;
  counts.set(label, group);
 }
 for (const [label, group] of counts) {
  const amount = priceLabel(group.line, group.count);
  summary.append(el('p', label + ' × ' + group.count + ' · ' + amount));
 }
 if (basket.length) summary.append(el('strong', orderTotal()));
 document.querySelector('#review').disabled=!basket.length;
 const count = itemCount();
 const cartButton = document.querySelector('#cart');
 if (!cartButton.classList.contains('sf-cart-button')) cartButton.textContent='Корзина · '+count;
 try { localStorage.setItem(key,JSON.stringify(basket)); } catch {}
 document.dispatchEvent(new CustomEvent('storefront:cart-updated',{detail:{count,total:orderTotal()}}));
}
function el(tag,text){const n=document.createElement(tag);n.textContent=text;return n}
function show(title){document.querySelector('#title').textContent=title;body.replaceChildren();if(!dialog.open)dialog.showModal()}
function portionVariants(product) {
 return products.filter(item => item.group === product.group && item.name === product.name);
}
function choose(p, editIndex, editIndices){
 if (window.StorefrontProduct) return StorefrontProduct.open(p, editIndex, editIndices);
 show(p.name);
 if (p.byPiece) {
  const unitPrice = prices[p.id];
  body.append(el('p', unitPrice === undefined ? 'Цена за штуку уточняется' : money(unitPrice) + ' за штуку'));
 } else {
  body.append(el('p', p.recipe ? 'Стандартная порция · ' + p.size : (p.base||p.size)));
 }
 const initialLine = basket[editIndex];
 const form=el('form',''),selects=[];
 const variants = portionVariants(p);
 let sizeSelect;
 if(variants.length>1){
   body.lastChild.remove();
   const label=el('label','Размер порции');sizeSelect=document.createElement('select');
   for(const variant of variants)sizeSelect.add(new Option(variant.size,variant.id));
   sizeSelect.value = p.id;
   label.append(sizeSelect);form.append(label);
   if (p.ingredients && variants.some(variant => prices[variant.id] !== undefined)) {
    const comparison = el('p', '');
    comparison.id = 'shawarma-size-prices';
    comparison.append(el('strong', 'Цены без добавок'));
    for (const variant of variants) {
     const basePrice = prices[variant.id];
     const amount = basePrice === undefined ? 'цена уточняется' : money(basePrice);
     comparison.append(el('span', variant.size + ' — ' + amount));
    }
    sizeSelect.setAttribute('aria-describedby', comparison.id);
    form.append(comparison);
   }
 }
 for(const [slot,options] of Object.entries(p.choices||{})){
  const label=el('label',slot);
  const select=document.createElement('select');select.required=options.required;
  select.add(new Option(options.required?'Выберите вариант':'Без дополнительного гарнира',''));
  for(const option of options.values)select.add(new Option(option,option));
  if (initialLine) select.value = initialLine.selections[selects.length];
  label.append(select);form.append(label);selects.push(select);
 }
 let quantity;
 if (p.byPiece) {
  const label = el('label', 'Количество, шт.');
  quantity = document.createElement('input');
  quantity.type = 'number';
  quantity.min = '1';
  quantity.step = '1';
  quantity.required = true;
  quantity.value = String(initialLine?.quantity || 1);
  label.append(quantity);
  form.append(label);
 }
 if (p.ingredients) {
  const photo = document.querySelector(`[data-product="${CSS.escape(variants[0].id)}"] .photo img`).cloneNode();
  photo.className = 'shaw-photo';
  body.prepend(photo);
 }
 const saveShawarma = p.ingredients && shawarmaEditor(form,p,sizeSelect,initialLine);
 const changes = {...basket[editIndex]?.burgerChanges};
 if (p.recipe) burgerEditor(form, p.recipe, changes);
 const saveFries = window.Fries && Fries.supports(p) ? Fries.editor(form,p,selects,initialLine,toppingPriceHint) : null;
 const sauces = !initialLine && p.ingredients ? recommendationEditor(form, products.filter(item => item.group === 'Соусы'), 'Соус отдельно') : new Map();
 const extraQuantities = initialLine ? new Map() : recommendationEditor(form, recommendationProducts(p));
 function currentLine() {
  const line = {id: sizeSelect?.value || p.id, selections: selects.map(s => s.value)};
  if (quantity) line.quantity = quantity.valueAsNumber;
  if (Object.keys(changes).length) line.burgerChanges = changes;
  if (saveFries) saveFries(line);
  if (saveShawarma) saveShawarma(line);
  return line;
 }
 const price = el('output', '');
 price.className = 'item-price';
 price.setAttribute('aria-label', 'Цена позиции');
 function updatePrice() {
  if (quantity && (!quantity.validity.valid || !Number.isSafeInteger(quantity.valueAsNumber))) {
   price.textContent = 'Укажите целое количество от 1';
   return;
  }
  const line = currentLine();
  const amount = priceLabel(line);
  price.textContent = linePrice(line).total === null ? amount : 'За позицию · ' + amount;
  if (extraQuantities.size || sauces.size) {
   let total = linePrice(line).total;
   if (total !== null) total *= line.quantity || 1;
   for (const [id,qty] of [...sauces,...extraQuantities]) {
    if (total === null || prices[id] === undefined) { total = null; break; }
    total += prices[id] * qty;
   }
   price.textContent += total === null ? ' · Сумма с дополнениями уточняется' : ' · К добавлению · ' + money(total);
  }
 }
 updatePrice();
 form.addEventListener('input', updatePrice);
 form.addEventListener('change', updatePrice);
 form.addEventListener('click', updatePrice);
 form.append(price);
 const add = el('button', editIndex === undefined ? 'Добавить в корзину' : 'Сохранить изменения');if (p.ingredients) {
  const footer = el('div','');
  footer.className = 'shaw-footer';
  footer.append(price,add);
  form.append(footer);
 } else form.append(add);
 body.append(form);
 if (initialLine) {
  const cancel = el('button', 'Отменить изменения');
  cancel.type = 'button';
  cancel.className = 'cancel-edit';
  cancel.onclick = () => cart({focusIndex: editIndex});
  body.append(cancel);
  const firstSelection = sizeSelect || selects[0];
  firstSelection?.focus();
 }
 form.onsubmit = event => {
  event.preventDefault();
  const line = currentLine();
  if (!valid(line)) return;
  if (editIndex === undefined) {
   basket.push(line);
   for (const [id, qty] of [...sauces,...extraQuantities]) {
    for (let n = 0; n < qty; n++) basket.push({id, selections: []});
   }
  }
  else basket[editIndex] = line;
  sync();
  if (editIndex === undefined) dialog.close();
  else cart({focusIndex: editIndex});
 };
}
function cart(options) { return window.StorefrontCart.open(options); }
document.addEventListener('click',e=>{const card=e.target.closest('article[data-product]'); if(card && (e.target.closest('[data-open]') || byId.get(card.dataset.product)?.ingredients)) choose(byId.get(card.dataset.product))});
document.querySelector('#cart').onclick=cart;document.querySelector('#close').onclick=()=>dialog.close();sync();

document.querySelector('#review').onclick=cart;
const categoryNav = document.querySelector('nav[aria-label="Категории меню"]');
const links = [...categoryNav.querySelectorAll('a')];
const sections = links.map(link => document.querySelector(link.hash));
let lastStripWidth;
function updateCategory() {
 const strip = categoryNav.getBoundingClientRect();
 const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
 const belowNav = Math.ceil(strip.bottom) + 24;
 const available = sections.map((section, index) => ({section, index})).filter(({section}) => section && !section.hidden && section.getClientRects().length);
 if (!available.length || !strip.width) return;
 const inView = available.findLast(({section}) => section.getBoundingClientRect().top <= belowNav);
 const current = (atBottom ? available.at(-1) : (inView || available[0])).index;
 const active = links[current];
 if (active.hasAttribute('aria-current') && strip.width === lastStripWidth) return;
 lastStripWidth = strip.width;
 links.forEach((link, index) => {
  link.classList.toggle('current', index === current);
  if (index === current) link.setAttribute('aria-current', 'location');
  else link.removeAttribute('aria-current');
 });
 const bounds = active.getBoundingClientRect();
 if (bounds.left < strip.left) {
  categoryNav.scrollLeft += bounds.left - strip.left - parseFloat(getComputedStyle(categoryNav).paddingLeft);
 } else if (bounds.right > strip.right) {
  categoryNav.scrollLeft += bounds.right - strip.right + parseFloat(getComputedStyle(categoryNav).paddingRight);
 }
}
updateCategory();
window.addEventListener('scroll', updateCategory, {passive:true});
window.addEventListener('resize', updateCategory);
document.addEventListener('storefront:filters-changed', updateCategory);
