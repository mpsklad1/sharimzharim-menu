'use strict';

window.Fries = (() => {
  const portions = new Set(['00027', '00028']);
  const toppings = new Map([
    ['parmesan', { name: 'Тёртый пармезан', image: 'parmesan' }],
    ['truffleOil', { name: 'Трюфельное масло', image: 'truffle-oil' }]
  ]);
  const isFriesChoice = value => typeof value === 'string' && value.startsWith('Картофель фри · ');

  function supports(product) {
    return portions.has(product.id) ||
      Object.values(product.choices || {}).some(choice => choice.values.some(isFriesChoice));
  }

  function valid(product, line) {
    if (line.friesExtras === undefined) return true;
    const extras = line.friesExtras;
    if (!extras || Array.isArray(extras) || typeof extras !== 'object') return false;
    const slots = Object.keys(product.choices || {});
    return Object.entries(extras).every(([slot, values]) => {
      const applies = slot === 'portion' ? portions.has(product.id) :
        isFriesChoice(line.selections[slots.indexOf(slot)]);
      return applies && Array.isArray(values) && values.length === new Set(values).size &&
        values.every(value => toppings.has(value));
    });
  }

  function notes(product, line) {
    const notes = [];
    for (const slot of portions.has(product.id) ? ['portion'] : Object.keys(product.choices || {})) {
      const values = line.friesExtras?.[slot];
      if (!values?.length) continue;
      const names = [...toppings].filter(([key]) => values.includes(key)).map(([, topping]) => topping.name);
      const prefix = slot === 'portion' ? '' : slot + ' — ';
      notes.push(prefix + names.join(', '));
    }
    return notes;
  }

  function options(slot, selected = [], priceHint) {
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'fries-options';
    const legend = document.createElement('legend');
    legend.textContent = slot === 'portion' ? 'Добавки к фри' : 'Добавки к фри · ' + slot;
    fieldset.append(legend);
    for (const [key, topping] of toppings) {
      const label = document.createElement('label');
      label.className = 'fries-option';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = key;
      input.checked = selected.includes(key);
      const photo = document.createElement('img');
      photo.src = '/test-menu/img/food/' + topping.image + '.webp';
      photo.alt = '';
      photo.width = photo.height = 44;
      photo.className = 'fries-photo';
      const text = document.createElement('span');
      const price = document.createElement('small');
      price.id = 'fries-price-' + slot.replaceAll(' ', '-') + '-' + key;
      price.textContent = priceHint(key);
      text.append(topping.name, price);
      input.setAttribute('aria-label', topping.name);
      input.setAttribute('aria-describedby', price.id);
      label.append(input, photo, text);
      fieldset.append(label);
    }
    return fieldset;
  }

  function editor(form, product, selects, line, priceHint = () => 'Доплата уточняется') {
    const groups = new Map();
    if (portions.has(product.id)) {
      const group = options('portion', line?.friesExtras?.portion, priceHint);
      form.append(group);
      groups.set('portion', group);
    }
    Object.entries(product.choices || {}).forEach(([slot, choice], index) => {
      if (!choice.values.some(isFriesChoice)) return;
      const select = selects[index];
      function refresh(selected) {
        if (isFriesChoice(select.value)) {
          if (groups.has(slot)) return;
          const group = options(slot, selected, priceHint);
          select.closest('label').after(group);
          groups.set(slot, group);
        } else {
          groups.get(slot)?.remove();
          groups.delete(slot);
        }
      }
      refresh(line?.friesExtras?.[slot]);
      select.addEventListener('change', () => refresh());
    });
    return updated => {
      const extras = {};
      for (const [slot, group] of groups) {
        const selected = [...group.querySelectorAll('input:checked')].map(input => input.value);
        if (selected.length) extras[slot] = selected;
      }
      if (Object.keys(extras).length) updated.friesExtras = extras;
    };
  }

  return { supports, valid, notes, editor };
})();
