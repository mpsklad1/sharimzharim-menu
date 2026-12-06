'use strict';

window.StorefrontProduct = (() => {
 function baseParts(product) {
  if (!product.base || !product.choices) return [];
  const [name, spec = ''] = product.base.split(' · ');
  const [size, count] = spec.split(' × ');
  const variants = products.filter(item => item.name === name && !item.choices);
  const base = variants.find(item => item.size === size) || variants[0];
  return base ? Array(Number(count || 1)).fill(base) : [];
 }

 function ingredientNames(product) {
  if (product.choices) return baseParts(product).flatMap(ingredientNames);
  if (product.recipe) return Object.entries(product.recipe)
   .filter(([,portions]) => portions > 0)
   .map(([id]) => burgerOptions.get(id)).filter(Boolean);
  return Object.keys(product.ingredients || {});
 }

 function validParts(product, line) {
  if (line.comboSauces !== undefined) {
   if (!line.comboSauces || typeof line.comboSauces !== 'object' || Array.isArray(line.comboSauces)) return false;
   const slots = Object.keys(product.choices || {});
   const allowed = new Set(shawarmaOptions.filter(option => option.sauce).map(option => option.id));
   if (!Object.entries(line.comboSauces).every(([name, ids]) => {
    const value = line.selections[slots.indexOf(name)];
    return value && choiceProduct(value)?.group === 'Гарниры' && Array.isArray(ids) &&
     ids.length === new Set(ids).size && ids.every(id => allowed.has(id));
   })) return false;
  }
  if (line.comboParts === undefined) return true;
  const bases = baseParts(product);
  return Array.isArray(line.comboParts) && bases.length > 0 && line.comboParts.length === bases.length &&
   line.comboParts.every((part, i) => part === null || (part && typeof part === 'object' &&
    Object.keys(part).every(key => key === 'removed' || key === 'addons') && validShawarma(bases[i], part)));
 }

 const without = {
  'Томат':'томата','Лаваш':'лаваша','Куриное бедро':'куриного бедра',
  'Капуста пекинская':'пекинской капусты','Огурец свежий':'свежего огурца','Огурец маринованный':'маринованного огурца',
  'Шампиньоны жареные':'жареных шампиньонов','Лук красный':'красного лука','Картофель фри':'картофеля фри',
  'Соус белый':'белого соуса','Соус красный':'красного соуса','Соус розовый':'розового соуса',
  'Соус сырный':'сырного соуса','Соус укропный':'укропного соуса','Укроп и петрушка':'укропа и петрушки',
  'Моцарелла халяль':'моцареллы','Колбаска охотничья халяль':'охотничьей колбаски',
  'Говядина жареная':'жареной говядины','Говядина халяль':'говядины','Люля из курицы':'люля из курицы','Люля из говядины':'люля из говядины'
 };
 function partNotes(part) {
  return [...(part?.removed || []).map(name => without[name] ? 'без '+without[name] : 'убрать «'+name+'»'),
   ...(part?.addons || []).map(id => '+ ' + optionNames.get(id))];
 }
 function comboNotes(line) {
  const mains = line.comboParts ? baseParts(byId.get(line.id)).flatMap((base, i) => {
   const notes = partNotes(line.comboParts[i]);
   return notes.length ? [(line.comboParts.length > 1 ? (i + 1) + ' · ' : '') + base.name + ' · ' + notes.join(', ')] : [];
  }) : [];
  const sauces = Object.entries(line.comboSauces || {}).map(([name, ids]) =>
   name + ' · соус отдельно: ' + ids.map(id => shortSauce(optionNames.get(id))).join(', '));
  return [...mains, ...sauces];
 }

 function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
 }
 function action(text, fn, key, cls = '') {
  const node = element('button', cls, text);
  node.type = 'button';
  node.onclick = fn;
  if (key) node.dataset.control = key;
  return node;
 }
 function photo(product) {
  const card = document.querySelector('article[data-product="' + CSS.escape(portionVariants(product)[0].id) + '"]');
  const url = card?.querySelector('img')?.getAttribute('src');
  if (!url) return null;
  const img = element('img','sf-product-photo');
  img.src = url;
  img.alt = product.name;
  return img;
 }
 function shortSauce(name) { return name.replace(/^Соус\s+/i, ''); }
 function optionsGroup(label) {
  const node = element('div','sf-product-chips');
  node.setAttribute('role','group');
  node.setAttribute('aria-label',label);
  return node;
 }
 function chip(text, selected, fn, key) {
  const node = action(text,fn,key,'sf-product-chip');
  node.setAttribute('aria-pressed',String(selected));
  return node;
 }
 function toggleValue(object, key, val) {
  const values = new Set(object[key] || []);
  if (values.has(val)) values.delete(val);
  else values.add(val);
  if (values.size) object[key] = [...values].sort();
  else delete object[key];
 }
 function sumLabel(id) { return prices[id] === undefined ? 'Цена уточняется' : money(prices[id]); }
 function choiceProduct(value) {
  return products.find(item => item.name + ' · ' + item.size === value);
 }
 const toppings = [['parmesan','Тёртый пармезан'],['truffleOil','Трюфельное масло']];

 function open(product, editIndex, editIndices) {
  const editing = editIndex !== undefined;
  // A combo opened from a dish keeps that dish's quantity control.
  const quantityEditable = !product.choices && (!editing || product.byPiece);
  let line = editing ? structuredClone(basket[editIndex]) : {id:product.id, selections:Object.keys(product.choices || {}).map(() => '')};
  let qty = line.quantity || (editing ? editIndices?.length || 1 : 1);
  const extraQuantities = new Map();
  const sideSauces = products.filter(item => item.group === 'Соусы');
  let carriedSideSauces = false;
  const expanded = new Set();
  let screen = null, root, scroller, mainScroll = 0, focusControl, message = '';
  let proposedMors = 'Морс клюквенный · 330 мл';
  const parentDialog = dialog;
  const returnToCart = () => cart({focusIndex:editIndex, revealFocus:true});
  function dismiss() {
   if (editing) returnToCart();
   else parentDialog.close();
  }
  function selectionTotal(draft) {
   const {total} = linePrice(draft);
   if (total === null) return null;
   let sum = total * qty;
   for (const [id, count] of extraQuantities) {
    if (prices[id] === undefined) return null;
    sum += prices[id] * count;
   }
   return sum;
  }
  function changeScreen(next, key) {
   if (!screen) mainScroll = scroller?.scrollTop || 0;
   screen = next;
   focusControl = key;
   message = '';
   render({reset:true});
  }
  function backFromChild() {
   const key = screen.source;
   changeScreen(null, key);
  }
  function pickSize(variant) {
   line.id = variant.id;
   if (line.removed) line.removed = line.removed.filter(name => Object.hasOwn(variant.ingredients || {}, name));
   render();
  }
  function sizePicker(group, item) {
   const variants = portionVariants(item);
   if (variants.length < 2) {
    group.append(element('p','sf-product-weight',item.recipe?'Стандартная порция · '+item.size:item.size));
    return;
   }
   const choices = element('div','sf-product-sizes');
   choices.setAttribute('role','radiogroup');
   choices.setAttribute('aria-label','Размер');
   variants.forEach((variant,i) => {
    const label = element('label','sf-product-size');
    const input = element('input','sf-product-radio');
    input.type = 'radio'; input.name = 'storefront-product-size';
    input.checked = line.id === variant.id;
    input.dataset.control = 'size-' + variant.id;
    input.onchange = () => pickSize(variant);
    const title = variants.length === 2 ? (i === 0 ? 'ПОМЕНЬШЕ' : 'ПОБОЛЬШЕ') : variant.size;
    label.append(input,element('strong','',title),element('span','',variant.size),element('b','',sumLabel(variant.id)));
    choices.append(label);
   });
   group.append(choices);
  }
  function moreGroup(container, title, hint, key, fill) {
   const btn = action('',() => {
    if (expanded.has(key)) expanded.delete(key);
    else expanded.add(key);
    render();
   },'toggle-'+key,'sf-product-disclosure');
   btn.append(element('strong','',title),element('span','',hint),element('b','',expanded.has(key)?'−':'+'));
   btn.setAttribute('aria-expanded',String(expanded.has(key)));
   container.append(btn);
   if (expanded.has(key)) {
    const content=element('div','sf-product-disclosure-body');
    fill(content);
    container.append(content);
   }
  }
  function recipe(container, item, draft, prefix) {
   const sauces = shawarmaOptions.filter(option => option.sauce);
   const extras = shawarmaOptions.filter(option => !option.sauce);
   function choices(where, options) {
    const row = optionsGroup(options === sauces ? 'Добавь соус' : 'Допы');
    for (const opt of options) {
     row.append(chip(shortSauce(opt.name) + ' ' + toppingPriceHint(opt.id),draft.addons?.includes(opt.id) || false,() => {
      toggleValue(draft,'addons',opt.id); render();
     },prefix+opt.id));
    }
    where.append(row);
   }
   container.append(element('h3','','Добавь соус'));
   choices(container,sauces);
   moreGroup(container,'Допы','курица, говядина · '+extras.length,prefix+'extras',where=>choices(where,extras));
   moreGroup(container,'Убрать из состава',draft.removed?.length ? 'Убрано: '+draft.removed.length : 'ничего не убрано',prefix+'remove',where=>{
    const row=optionsGroup('Убрать из состава');
    for (const name of Object.keys(item.ingredients)) {
     row.append(chip(name,draft.removed?.includes(name)||false,()=>{
      toggleValue(draft,'removed',name);render();
     },prefix+'remove-'+name));
    }
    where.append(row);
   });
  }
  function portionCounter(count, less, more, key, enterCount) {
   const box=element('div','sf-product-counter');
   const down=action('−',less,key+'-less');
   down.setAttribute('aria-label',key==='units'?'Меньше':'Убрать порцию — '+key);
   const up=action('+',more,key+'-more');
   up.setAttribute('aria-label',key==='units'?'Больше':'Добавить порцию — '+key);
   down.disabled = count <= (key==='units'?1:0);
   let display=element('output','',String(count));
   if(enterCount) {
    display=element('input','sf-product-quantity');
    display.type='number';display.min='1';display.max=String(Number.MAX_SAFE_INTEGER);
    display.step='1';display.required=true;display.value=String(count);display.inputMode='numeric';
    display.setAttribute('aria-label','Количество, шт.');
    display.oninput=()=>{
     if(!display.validity.valid)return;
     down.disabled=display.valueAsNumber<=1;
     enterCount(display.valueAsNumber);
    };
   }
   box.append(down,display,up);
   return box;
  }
  function recommended(where, items) {
   const list=element('div','sf-product-recs');
   for (const item of items) {
    const card=element('div','sf-product-rec');
    const img=photo(item); if(img)card.append(img);
    const name=item.name+' · '+item.size, n=extraQuantities.get(item.id)||0;
    function change(delta) {
     if(n+delta)extraQuantities.set(item.id,n+delta);
     else extraQuantities.delete(item.id);
     render();
    }
    card.append(element('strong','',name),element('small','',sumLabel(item.id)),portionCounter(n,()=>change(-1),()=>change(1),name));
    list.append(card);
   }
   where.append(list);
  }
  function fries(where, draft, key, prefix) {
   where.append(element('h3','','Добавки к фри'));
   const row=optionsGroup('Добавки к фри');
   for (const [id,name] of toppings) {
    row.append(chip(name+' · '+toppingPriceHint(id),draft.friesExtras?.[key]?.includes(id)||false,()=>{
     draft.friesExtras ||= {};
     toggleValue(draft.friesExtras,key,id);
     if (!Object.keys(draft.friesExtras).length) delete draft.friesExtras;
     render();
    },prefix+id));
   }
   where.append(row);
  }
  function drinkButtons(target, name, values, selected, set) {
   const group=optionsGroup(name);
   const ordered=[...values].sort((a,b)=>Number(b.includes('клюквен'))-Number(a.includes('клюквен')));
   for(const value of ordered) {
    const label=value.includes('клюквен')?'Клюква':value.includes('облепих')?'Облепиха':value;
    group.append(chip(label,value===selected,()=>{set(value);render();},name+'-'+value));
   }
   target.append(group);
  }
  function offers(where,item) {
   if(!item.ingredients || editing) return;
   const available = products.filter(other => other.choices && baseParts(other).length === 1 && baseParts(other)[0].ingredients);
   if(!available.some(combo => baseParts(combo)[0].name === item.name)) return;
   const choices=element('div','sf-product-offers');
   const cards=[];
   for(const combo of available) {
    const base=baseParts(combo)[0];
    // Keep every requested exclusion on conversion. A different recipe must not silently reintroduce it.
    if(line.removed?.some(name=>!Object.hasOwn(base.ingredients,name)))continue;
    const slots=Object.entries(combo.choices);
    const side=slots.find(([key])=>key.startsWith('Гарнир '));
    const drink=slots.find(([key])=>key.startsWith('Морс '));
    if(!side || !drink)continue;
    const size=side[1].values.find(value=>value.startsWith('Картофель фри'));
    if(!size)continue;
    const single=[prices[base.id],prices[choiceProduct(size)?.id],prices[choiceProduct(proposedMors)?.id]];
    const sum=single.every(Number.isFinite) ? single.reduce((a,b)=>a+b,0) : null;
    cards.push({combo,base,slots,side,drink,size,saving:sum===null?0:sum-(prices[combo.id]??sum)});
   }
   if(!cards.length)return;
   where.append(element('h3','',cards.every(card=>card.saving>0)?'Выгоднее в комбо':'Собрать комбо'),element('p','sf-product-weight','Морс'));
   drinkButtons(where,'Морс',cards[0].drink[1].values,proposedMors,value=>{proposedMors=value;});
   for(const card of cards) {
    const {combo,base,slots,side,drink,size,saving}=card;
    const candidate={id:combo.id,selections:slots.map(([slot])=>slot===side[0]?size:slot===drink[0]?proposedMors:'')};
    const part={};
    if(line.addons?.length)part.addons=[...line.addons];
    if(line.removed?.length)part.removed=[...line.removed];
    if(Object.keys(part).length)candidate.comboParts=[part];
    const total=selectionTotal(candidate);
    const offerPrice=total===null?'Цена уточняется':money(total);
    const priceText=qty>1?qty+' комбо · '+offerPrice:offerPrice;
    const button=action('',()=>{
     carriedSideSauces=sideSauces.some(sauce=>extraQuantities.has(sauce.id));
     if(carriedSideSauces)expanded.add('sauce-aside');
     product=combo;
     line=candidate;
     show(combo.name); render({reset:true});
    },'offer-'+combo.id,'sf-product-offer');
    const thumbs=element('span','sf-product-offer-photos');
    thumbs.setAttribute('aria-hidden','true');
    for(const value of [size,proposedMors]) {
     const part=choiceProduct(value);
     const image=part && photo(part);
     if(image){image.alt='';thumbs.append(image);}
    }
    if(thumbs.childElementCount)button.append(thumbs);
    button.append(element('strong','',combo.name==='Классическое'?'Комбо':'Комбо «'+combo.name+'»'),
     element('span','',base.name+' '+base.size+' + '+size+' + морс'),element('b','',priceText));
    if(extraQuantities.size)button.append(element('span','','С учётом дополнений'));
    if(saving>0)button.append(element('small','sf-product-saving','Выгода '+money(saving*qty)));
    choices.append(button);
   }
   where.append(choices);
  }
  function rowButton(where, title, detail, item, key, fn) {
   const row=action('',fn,key,'sf-product-row');
   if(item){const img=photo(item);if(img)row.append(img);}
   const copy=element('span','sf-product-row-copy');
   copy.append(element('strong','',title));
   if(detail)copy.append(element('small','',detail));
   row.append(copy,element('b','','Изменить ›'));
   where.append(row);
  }
  function setOverview(where) {
   const bases=baseParts(product);
   where.append(element('p','sf-product-weight',product.base));
   bases.forEach((item,i)=>{
    const title=(bases.length>1?(i+1)+' · ':'')+item.name;
    const notes=partNotes(line.comboParts?.[i]).join(', ');
    if(item.ingredients) {
     rowButton(where,title,notes||item.size,item,'base-'+i,()=>changeScreen({source:'base-'+i,kind:'base',i,item,draft:structuredClone(line.comboParts?.[i]||{})}));
    } else {
     const row=element('div','sf-product-row');
     const img=photo(item);if(img)row.append(img);
     row.append(element('strong','',title));where.append(row);
    }
   });
   Object.entries(product.choices).forEach(([name,options],i)=>{
    const current=line.selections[i];
    if(name.startsWith('Морс')) {
     const row=element('div','sf-product-drink');
     row.append(element('strong','',name));
     drinkButtons(row,name,options.values,current,value=>{line.selections[i]=value;message='';});
     where.append(row);
    } else {
     const detail = current || (options.required?'Выберите гарнир':'Без дополнительного гарнира');
     const notes=(line.friesExtras?.[name]||[]).map(id=>toppings.find(pair=>pair[0]===id)?.[1]).filter(Boolean);
     for(const id of line.comboSauces?.[name] || []) notes.push(optionNames.get(id));
     rowButton(where,name,[detail,...notes].join(' · '),choiceProduct(current),'slot-'+i,()=>{
      const draft={value:current,sauces:[...(line.comboSauces?.[name] || [])]};
      if(line.friesExtras?.[name]) draft.friesExtras={[name]:[...line.friesExtras[name]]};
      changeScreen({source:'slot-'+i,kind:'slot',i,name,options,draft});
     });
    }
   });
  }
  function setChild(where) {
   if(screen.kind==='base') {
    where.append(element('h2','',screen.item.name),element('p','sf-product-weight',screen.item.size));
    recipe(where,screen.item,screen.draft,'base'+screen.i);
   } else {
    where.append(element('h2','',screen.name));
    const group=optionsGroup(screen.name);
    const values=screen.options.required ? screen.options.values : ['',...screen.options.values];
    values.forEach(value=>group.append(chip(value||'Без дополнительного гарнира',value===screen.draft.value,()=>{
     if(!value.startsWith('Картофель фри')) delete screen.draft.friesExtras;
     if(!value) delete screen.draft.sauces;
     screen.draft.value=value;message='';render();
    },'side-'+value)));
    where.append(group);
    if(screen.draft.value.startsWith('Картофель фри')) fries(where,screen.draft,screen.name,'slot-extra-');
    if(screen.draft.value) {
     where.append(element('h3','','Соус отдельно'));
     const sauces=optionsGroup('Соус отдельно');
     for(const option of shawarmaOptions.filter(option=>option.sauce)) {
      sauces.append(chip(shortSauce(option.name)+' '+toppingPriceHint(option.id),screen.draft.sauces?.includes(option.id)||false,()=>{
       toggleValue(screen.draft,'sauces',option.id);render();
      },'slot-sauce-'+option.id));
     }
     where.append(sauces);
    }
   }
  }
  function acceptChild() {
   if(screen.kind==='base') {
    line.comboParts ||= baseParts(product).map(()=>null);
    line.comboParts[screen.i]=Object.keys(screen.draft).length ? screen.draft : null;
    if(line.comboParts.every(part=>!part))delete line.comboParts;
   } else {
    if(screen.options.required && !screen.draft.value){message='Выберите гарнир';render();return;}
    line.selections[screen.i]=screen.draft.value;
    if(line.comboSauces)delete line.comboSauces[screen.name];
    if(screen.draft.value && screen.draft.sauces?.length){
     line.comboSauces ||= {};line.comboSauces[screen.name]=[...screen.draft.sauces];
    }
    if(line.comboSauces && !Object.keys(line.comboSauces).length)delete line.comboSauces;
    if(line.friesExtras)delete line.friesExtras[screen.name];
    if(screen.draft.friesExtras?.[screen.name]){
     line.friesExtras ||= {};line.friesExtras[screen.name]=screen.draft.friesExtras[screen.name];
    }
    if(line.friesExtras && !Object.keys(line.friesExtras).length)delete line.friesExtras;
   }
   backFromChild();
  }
  function save() {
   const missing=Object.entries(product.choices||{}).findIndex(([,slot],i)=>slot.required&&!line.selections[i]);
   if(missing>=0){
    const key=Object.keys(product.choices)[missing];
    message='Выберите вариант: '+key;
    render();
    const control=key.startsWith('Морс') ? [...root.querySelectorAll('[role="group"]')].find(group=>group.getAttribute('aria-label')===key)?.querySelector('button') : root.querySelector('[data-control="slot-'+missing+'"]');
    control?.focus();
    return;
   }
   if(product.byPiece) {
    if(!root.querySelector('.sf-product-quantity')?.reportValidity())return;
    line.quantity=qty;
   }
   if(!valid(line))return;
   if(editing){
    for(const i of editIndices||[editIndex])basket[i]=structuredClone(line);
   }else{
    const units=product.byPiece?1:qty;
    for(let i=0;i<units;i++)basket.push(structuredClone(line));
    for(const [id,count] of extraQuantities)for(let i=0;i<count;i++)basket.push({id,selections:[]});
   }
   sync();
   if(editing)returnToCart();else parentDialog.close();
  }
  function render({reset=false}={}) {
   const scroll=reset ? (screen?0:mainScroll) : (scroller?.scrollTop || 0);
   const priorKey=focusControl || (!reset && document.activeElement?.dataset.control);
   focusControl=undefined;
   const item=byId.get(line.id), set=!!item.choices;
   root=element('div','sf-product '+(set?'sf-product-set':'sf-product-single'));
   body.replaceChildren(root);
   if(set){
    const header=element('div','sf-product-bar');
    if(screen) {
     const back=action('← К набору',backFromChild,'child-back','sf-product-back');back.setAttribute('aria-label','К набору');header.append(back);
    }else header.append(element('h2','',item.name));
    header.append(action('Закрыть',dismiss,'dismiss-set','sf-product-dismiss'));root.append(header);
   }else{
    const close=action('×',dismiss,'dismiss','sf-product-x');
    close.setAttribute('aria-label','Закрыть');root.append(close);
   }
   scroller=element('div','sf-product-scroll');root.append(scroller);
   const content=element('div','sf-product-content');
   if(set) {
    scroller.append(content);
    if(screen)setChild(content);else setOverview(content);
   } else {
    const img=photo(item);if(img)scroller.append(img);
    scroller.append(content);
    content.append(element('h2','',item.name));
    const desc=item.desc || (item.ingredients ? Object.keys(item.ingredients).join(', ') : '');
    if(desc)content.append(element('p','sf-product-desc',desc));
    if(!item.byPiece)sizePicker(content,item);
    offers(content,item);
    if(item.ingredients)recipe(content,item,line,'recipe-');
    if(item.recipe){
     line.burgerChanges ||= {};
     burgerEditor(content,item.recipe,line.burgerChanges);
     content.addEventListener('click',()=>updateTotal(),{capture:false});
    }
    if(window.Fries?.supports(item))fries(content,line,'portion','fries-');
    if(item.group==='Гарниры' && !editing) {
     content.append(element('h3','','Соус отдельно'));
     const sauces=optionsGroup('Соус отдельно');
     for(const option of shawarmaOptions.filter(option=>option.sauce)) {
      sauces.append(chip(shortSauce(option.name)+' '+toppingPriceHint(option.id),extraQuantities.has(option.id),()=>{
       if(extraQuantities.has(option.id))extraQuantities.delete(option.id);
       else extraQuantities.set(option.id,1);
       render();
      },'side-sauce-'+option.id));
     }
     content.append(sauces);
    }
   }
   if(!editing && !screen){
    if(item.ingredients || carriedSideSauces) {
     const count=sideSauces.reduce((sum,sauce)=>sum+(extraQuantities.get(sauce.id)||0),0);
     moreGroup(content,'Соус отдельно',count ? count+' шт.' : 'Выбрать порции','sauce-aside',where=>recommended(where,sideSauces));
    }
    moreGroup(content,'С этим часто берут','','more-food',where=>recommended(where,recommendationProducts(item)));
   }
   const footer=element('div','sf-product-footer');
   root.append(footer);
   if(message) {
    const error=element('p','sf-product-error',message);error.setAttribute('role','status');footer.append(error);
   }
   if(set && screen) {
    footer.append(action('ОК',acceptChild,'accept','sf-product-primary'));
   } else {
    if(item.byPiece) {
     const summary=element('p','sf-product-piece-summary');
     summary.append(element('span','sf-product-piece-count',qty+' шт.'),' · ',element('span','',prices[item.id]===undefined?'Цена за штуку уточняется':money(prices[item.id])+' за штуку'));
     footer.append(summary);
    }
    if(quantityEditable) {
     const input=item.byPiece ? count=>{qty=count;updateTotal();} : undefined;
     const decrease=()=>{
      qty--;
      if(qty===1)focusControl='units-more';
      render();
     };
     footer.append(portionCounter(qty,decrease,()=>{qty++;render();},'units',input));
    }
    const submit=action('',save,'save','sf-product-primary');
    footer.append(submit);
    updateTotal();
    if(editing){
     const cancel=action('Отменить изменения',returnToCart,'cancel','sf-product-cancel');
     footer.append(cancel);
    }
   }
   function updateTotal(){
    const count=footer.querySelector('.sf-product-piece-count');
    if(count)count.textContent=qty+' шт.';
    const submit=footer.querySelector('[data-control="save"]');
    if(!submit)return;
    const base=editing ? (set?'Сохранить набор':'Сохранить изменения') : 'В корзину';
    const sum=selectionTotal(line);
    submit.textContent=base+' · '+(sum===null?'цена уточняется':money(sum));
    let details=footer.querySelector('.sf-product-price-detail');
    const priceDetails=priceLabel(line,qty);
    if(sum===null && /добавки|доплата/i.test(priceDetails)) {
     if(!details){details=element('p','sf-product-price-detail');footer.prepend(details);}
     details.textContent=priceDetails;
    }else details?.remove();
   }
   scroller.scrollTop=scroll;
   if(priorKey)root.querySelector('[data-control="'+CSS.escape(priorKey)+'"]')?.focus({preventScroll:true});
   else if(reset) {
    const target=root.querySelector('h2') || root.querySelector('button');
    if(target){target.tabIndex=-1;target.focus({preventScroll:true});}
   }
  }
  show(product.name);
  render({reset:true});
  const trap = event=>{
   if(!root.isConnected){parentDialog.removeEventListener('cancel',trap);return;}
   if(screen || editing){event.preventDefault();if(screen)backFromChild();else dismiss();}
  };
  const leaveCart = () => { if (root.isConnected && parentDialog.open) parentDialog.close(); };
  if (editing) document.addEventListener('storefront:cart-closed',leaveCart);
  parentDialog.addEventListener('cancel',trap);
  parentDialog.addEventListener('close',()=>{
   document.removeEventListener('storefront:cart-closed',leaveCart);
   parentDialog.removeEventListener('cancel',trap);
  },{once:true});
 }
 return {open,validParts,comboNotes,ingredientNames};
})();
