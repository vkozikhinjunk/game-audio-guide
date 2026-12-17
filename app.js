/* Views (hash routing), step checkboxes with saved progress, LED meters, copy buttons. */
(() => {
  'use strict';

  /* ---------- views ---------- */
  const views = Array.from(document.querySelectorAll('.view'));
  const tabs = Array.from(document.querySelectorAll('.ch'));
  const names = views.map((v) => v.dataset.view);
  let shown = null;

  function route(initial) {
    const wanted = location.hash.replace('#', '');
    const name = names.includes(wanted) ? wanted : 'map';
    if (name === shown) return;
    shown = name;
    views.forEach((v) => { v.hidden = v.dataset.view !== name; });
    tabs.forEach((t) => {
      const on = t.getAttribute('href') === '#' + name;
      if (on) {
        t.setAttribute('aria-current', 'page');
        if (!initial) t.scrollIntoView({ block: 'nearest', inline: 'center' });
      } else {
        t.removeAttribute('aria-current');
      }
    });
    if (!initial) window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', () => route(false));
  route(true);

  /* ---------- progress ---------- */
  const KEY = 'igz.progress.v1';
  let done = {};
  try { done = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { done = {}; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(done)); } catch (e) { /* storage is optional */ } };

  const boxes = Array.from(document.querySelectorAll('.steps input[type="checkbox"]'));
  boxes.forEach((b) => {
    b.checked = !!done[b.id];
    if (!b.hasAttribute('aria-label')) b.setAttribute('aria-label', 'Шаг сделан');
    b.addEventListener('change', () => {
      if (b.checked) done[b.id] = 1; else delete done[b.id];
      save();
      refresh();
    });
  });

  function refresh() {
    let total = 0, checked = 0;
    document.querySelectorAll('.day').forEach((day) => {
      const list = Array.from(day.querySelectorAll('.steps input[type="checkbox"]'));
      const n = list.filter((b) => b.checked).length;
      total += list.length;
      checked += n;
      const count = day.querySelector('.count');
      if (count) count.textContent = n + ' из ' + list.length;
      day.classList.toggle('done', list.length > 0 && n === list.length);
      const led = document.querySelector('[data-led="' + day.dataset.day + '"]');
      if (led) {
        led.classList.toggle('on', n === list.length);
        led.classList.toggle('part', n > 0 && n < list.length);
      }
    });
    document.querySelectorAll('[data-total]').forEach((el) => {
      el.textContent = 'Сделано шагов: ' + checked + ' из ' + total;
    });
  }
  refresh();

  /* ---------- copy buttons on code blocks ---------- */
  document.querySelectorAll('pre').forEach((pre) => {
    const box = document.createElement('div');
    box.className = 'codebox';
    pre.parentNode.insertBefore(box, pre);
    box.appendChild(pre);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy';
    btn.textContent = 'Копировать';
    btn.addEventListener('click', async () => {
      const text = pre.innerText.replace(/\n$/, '');
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = 'Скопировано';
      } catch (e) {
        const range = document.createRange();
        range.selectNodeContents(pre);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        btn.textContent = 'Выделено: нажми Ctrl+C';
      }
      setTimeout(() => { btn.textContent = 'Копировать'; }, 2200);
    });
    box.appendChild(btn);
  });
})();
