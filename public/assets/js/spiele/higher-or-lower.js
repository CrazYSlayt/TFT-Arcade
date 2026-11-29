// TFT Arcade – Quiz „Higher or Lower“: links eine Karte mit Wert, rechts eine verdeckte – ist ihr Wert höher oder niedriger?
// Kategorien aus den Set-Daten: Champions pro Trait, Kosten, Reichweite, Shop-Odds je Level, XP bis zum nächsten Level, Kopien im Pool.
// Nie Gleichstand. Die Abstände werden kleiner (Runde 1–5 deutlich, ab 15 beliebig), die Uhr pro Frage kürzer.
// Eine falsche Antwort oder abgelaufene Zeit beendet die Serie; nach 50 richtigen ist das Spiel gewonnen.
// Daten: window.TFT_ARCADE_CHAMPIONS, window.TFT_ARCADE_SHOP · Rahmen: window.Arcade (arcade.js)
(function () {
  'use strict';

  const stage = document.getElementById('spielflaeche');
  const data = window.TFT_ARCADE_CHAMPIONS, shop = window.TFT_ARCADE_SHOP, A = window.Arcade;
  if (!stage || !data || !shop || !A) return;
  const esc = A.esc;

  const MAX_ROUNDS = 50, BASE = 100, BONUS = 50, FULL_MS = 1000;
  const limitFor = n => Math.max(3500, 7000 - n * 150);           // 7 s, je Runde 0,15 s weniger, nie unter 3,5 s
  const NEXT_MS = 1150, END_MS = 2200;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const champs = data.champions.filter(c => c.traits.length);
  const byId = Object.fromEntries(champs.map(c => [c.id, c]));
  const traitPool = data.traits.map(t => ({ ...t, n: t.champs.filter(id => byId[id]).length })).filter(t => t.n >= 2);
  const ord = n => ['1-cost', '2-cost', '3-cost', '4-cost', '5-cost'][n - 1];

  // Karten je Kategorie: { title, sub, value, unit, pic (HTML) }
  const champPic = c => `<img class="hl-pic cost-${c.cost}" src="${A.asset(c.img)}" alt="" width="960" height="480">`;
  const traitPic = t => `<span class="qz-trait is-big">${t.icon ? `<img src="${A.asset(t.icon)}" alt="">` : ''}</span>`;
  const coinPic = k => `<span class="hl-coin cost-${k}">${k}</span>`;
  const levelPic = (l, k) => `<span class="hl-level"><b>${l}</b><small>Level</small></span>${k ? coinPic(k) : ''}`;

  // ask(a, b): die Frage in einem Satz (b = verdeckte Karte), up/down: Beschriftung der Knöpfe
  const B = s => `<b>${esc(s)}</b>`;
  const CATS = [
    { id: 'trait', up: 'More', down: 'Fewer', w: 3, ask: (a, b) => `Does ${B(b.title)} have more or fewer champions than ${B(a.title)}?`,
      cards: () => traitPool.map(t => ({ title: t.name, value: t.n, unit: t.n === 1 ? 'champion' : 'champions', pic: traitPic(t), key: t.name })) },
    { id: 'cost', up: 'More', down: 'Less', w: 2, ask: (a, b) => `Does ${B(b.title)} cost more or less gold than ${B(a.title)}?`,
      cards: () => champs.map(c => ({ title: c.name, value: c.cost, unit: 'gold', pic: champPic(c), key: c.name })) },
    { id: 'range', up: 'Longer', down: 'Shorter', w: 2, ask: (a, b) => `Does ${B(b.title)} have a longer or shorter attack range than ${B(a.title)}?`,
      cards: () => champs.filter(c => c.range).map(c => ({ title: c.name, value: c.range, unit: c.range === 1 ? 'hex' : 'hexes', pic: champPic(c), key: c.name })) },
    { id: 'odds', up: 'Higher', down: 'Lower', w: 3, ask: (a, b) => `Is the shop chance for a ${B(b.title)} higher or lower than for a ${B(a.title)}?`,
      cards: () => shop.odds.slice(2, 10).flatMap((row, i) => row.map((p, k) => ({ title: `${ord(k + 1)} on level ${i + 3}`, value: p, unit: '%', pic: levelPic(i + 3, k + 1), key: `odds-${i}-${k}` })).filter(x => x.value > 0)) },
    { id: 'xp', up: 'More', down: 'Less', w: 1, ask: (a, b) => `Does ${B(b.title)} need more or less XP than ${B(a.title)}?`,
      cards: () => shop.xp.map((x, i) => ({ title: `Level ${i + 1} → ${i + 2}`, value: x, unit: 'XP', pic: levelPic(i + 1), key: `xp-${i}` })).filter((c, i) => i >= 2) },
    { id: 'bag', up: 'More', down: 'Fewer', w: 1, ask: (a, b) => `Are there more or fewer copies of ${B(b.title.toLowerCase())} in the pool than of ${B(a.title.toLowerCase())}?`,
      cards: () => shop.bag.map((b, k) => ({ title: `Each ${ord(k + 1)}`, value: b, unit: 'copies', pic: coinPic(k + 1), key: `bag-${k}` })) },
  ].map(c => ({ ...c, list: c.cards() })).filter(c => c.list.length >= 3);

  // Abstand je nach Runde: früh deutlich, später knapp
  function farEnough(a, b, n) {
    const d = Math.abs(a - b), r = Math.max(a, b) / Math.max(1, Math.min(a, b));
    if (!d) return false;
    if (n < 5) return r >= 1.6 || d >= 3;
    if (n < 15) return r >= 1.25 || d >= 2;
    return true;
  }
  function pair(n, lastCat) {
    const bag = CATS.flatMap(c => Array(c.w).fill(c)).filter(c => c.id !== lastCat || CATS.length < 2);
    for (let tries = 0; tries < 200; tries++) {
      const cat = bag[Math.floor(Math.random() * bag.length)];
      const [a, b] = A.shuffle(cat.list).slice(0, 2);
      if (a && b && a.key !== b.key && farEnough(a.value, b.value, tries < 150 ? n : 99)) return { cat, a, b };
    }
    return null;
  }

  let state = 'start', n = 0, score = 0, bonusSum = 0, cur = null, lastCat = '', locked = false, shownAt = 0, limit = 0, timer = null, raf = null, ui = {};
  let lost = null;

  const card = (c, hidden) => `<div class="hl-card${hidden ? ' is-hidden' : ''}">
      <div class="hl-art">${c.pic}</div>
      <p class="hl-title">${esc(c.title)}</p>
      <p class="hl-value"><b data-hl-val>${hidden ? '?' : c.value}</b><span>${esc(c.unit)}</span></p>
    </div>`;

  function stop() { clearTimeout(timer); cancelAnimationFrame(raf); }

  function intro() {
    stop();
    state = 'start';
    stage.innerHTML = `<div class="game-intro">
      <p class="game-kicker">One streak · ${CATS.length} categories · Set ${esc(data.set)}</p>
      <h2 class="game-title">Higher or Lower</h2>
      <div class="hl-preview" aria-hidden="true"><span>?</span><i>▲</i><i>▼</i></div>
      <p class="game-text">One card shows its number, the other one is hidden: is it higher or lower? Traits, costs, range, shop odds and XP of the current set. One mistake ends your streak, and the clock gets shorter as you go. Keys: <kbd>↑</kbd> higher, <kbd>↓</kbd> lower.</p>
      <button class="btn btn-gold btn-lg" type="button" data-game-start>Let’s go</button>
    </div>`;
    stage.querySelector('[data-game-start]').addEventListener('click', start);
  }

  function start() {
    stop();
    n = 0; score = 0; bonusSum = 0; lastCat = ''; lost = null;
    state = 'play';
    stage.innerHTML = `<div class="qz hl">
      <div class="hud">
        <div class="hud-side"><span class="hud-pill">Streak <b data-hl-n>0</b></span></div>
        <span class="hud-pill hud-score">Points <b data-hl-score>0</b></span>
        <div class="hud-side"></div>
      </div>
      <div class="hud-bar" aria-hidden="true"><span data-hl-bar></span></div>
      <p class="hl-q" data-hl-q aria-live="polite"></p>
      <div class="hl-duel" data-hl-duel></div>
      <p class="game-msg" data-hl-msg aria-live="polite"></p>
      <div class="hl-btns" role="group" aria-label="Answers">
        <button class="hl-btn is-up" type="button" data-hl-up aria-keyshortcuts="ArrowUp"></button>
        <button class="hl-btn is-down" type="button" data-hl-down aria-keyshortcuts="ArrowDown"></button>
      </div>
    </div>`;
    const q = s => stage.querySelector(s);
    ui = { n: q('[data-hl-n]'), score: q('[data-hl-score]'), bar: q('[data-hl-bar]'), q: q('[data-hl-q]'), duel: q('[data-hl-duel]'), msg: q('[data-hl-msg]'), up: q('[data-hl-up]'), down: q('[data-hl-down]') };
    ui.up.addEventListener('click', () => answer(true));
    ui.down.addEventListener('click', () => answer(false));
    show();
  }

  function show() {
    cur = pair(n, lastCat);
    if (!cur) return finish(true);
    lastCat = cur.cat.id;
    locked = false;
    ui.q.innerHTML = cur.cat.ask(cur.a, cur.b);
    ui.up.textContent = `▲ ${cur.cat.up}`;
    ui.down.textContent = `▼ ${cur.cat.down}`;
    ui.duel.innerHTML = `${card(cur.a)}<span class="hl-vs">vs</span>${card(cur.b, true)}`;
    ui.duel.className = 'hl-duel is-new';
    ui.msg.className = 'game-msg';
    ui.msg.innerHTML = '&nbsp;';
    [ui.up, ui.down].forEach(b => { b.disabled = false; b.classList.remove('is-right', 'is-wrong'); });
    ui.bar.style.transform = 'scaleX(1)';
    ui.bar.parentElement.classList.remove('is-hurry');
    limit = limitFor(n);
    const imgs = [...ui.duel.querySelectorAll('img')];
    const loaded = Promise.all(imgs.map(im => im.decode ? im.decode().catch(() => {}) : Promise.resolve()));
    shownAt = 0;
    const me = cur;
    Promise.race([loaded, new Promise(r => setTimeout(r, 1000))]).then(() => {
      if (state !== 'play' || cur !== me || locked) return;
      shownAt = performance.now();
      timer = setTimeout(() => { if (state === 'play' && cur === me && !locked) answer(null); }, limit);
      tick();
    });
  }

  function tick() {
    cancelAnimationFrame(raf);
    let lastSec = null;
    const step = () => {
      if (locked || !shownAt) return;
      const left = Math.max(0, limit - (performance.now() - shownAt)), s = Math.ceil(left / 1000);
      ui.bar.style.transform = `scaleX(${left / limit})`;
      ui.bar.parentElement.classList.toggle('is-hurry', left < limit / 3);
      if (s !== lastSec) { if (s <= 2 && s > 0 && lastSec !== null) A.sound('tick'); lastSec = s; }
      if (left > 0) raf = requestAnimationFrame(step);
    };
    step();
  }

  // up = true (höher) | false (niedriger) | null (Zeit abgelaufen)
  function answer(up) {
    if (state !== 'play' || locked) return;
    locked = true;
    stop();
    const higher = cur.b.value > cur.a.value, ok = up !== null && up === higher;
    const val = ui.duel.querySelector('.hl-card.is-hidden [data-hl-val]');
    ui.duel.querySelector('.hl-card.is-hidden').classList.add('is-open', ok ? 'is-ok' : 'is-bad');
    countUp(val, cur.b.value);
    const btn = up === true ? ui.up : up === false ? ui.down : null;
    [ui.up, ui.down].forEach(b => { b.disabled = true; });
    if (btn) btn.classList.add(ok ? 'is-right' : 'is-wrong');
    (higher ? ui.up : ui.down).classList.add('is-right');
    ui.bar.parentElement.classList.remove('is-hurry');
    if (ok) {
      const ms = performance.now() - shownAt;
      const bonus = Math.round(BONUS * Math.max(0, Math.min(1, 1 - (ms - FULL_MS) / (limit - FULL_MS))));
      n++; score += BASE + bonus; bonusSum += bonus;
      ui.n.textContent = n;
      ui.score.textContent = score.toLocaleString('en-US');
      ui.msg.className = 'game-msg is-ok';
      ui.msg.textContent = `Correct! ${cur.b.title}: ${cur.b.value} ${cur.b.unit}. +${BASE + bonus}`;
      A.sound('ok');
      timer = setTimeout(() => { if (n >= MAX_ROUNDS) finish(true); else show(); }, reduced ? NEXT_MS + 300 : NEXT_MS);
    } else {
      lost = { a: cur.a, b: cur.b };
      ui.bar.style.transform = 'scaleX(0)';
      ui.msg.className = 'game-msg is-bad';
      ui.msg.textContent = `${up === null ? 'Time’s up' : 'Wrong'} – ${cur.b.title}: ${cur.b.value} ${cur.b.unit} vs ${cur.a.title}: ${cur.a.value} ${cur.a.unit}.`;
      A.sound('lose');
      timer = setTimeout(() => finish(false), END_MS);
    }
  }

  function countUp(el, to) {
    if (reduced || typeof to !== 'number' || to <= 1) { el.textContent = to; return; }
    const t0 = performance.now(), dur = 420;
    const step = () => { const p = Math.min(1, (performance.now() - t0) / dur); el.textContent = Math.round(to * p); if (p < 1) requestAnimationFrame(step); };
    step();
  }

  function finish(won) {
    state = 'done';
    stop();
    A.finishRound({
      value: score,
      title: won ? 'Unbeatable – 50 in a row!' : n >= 25 ? 'What a streak!' : n >= 12 ? 'Great streak!' : n >= 5 ? 'Not bad at all!' : 'There’s room to improve!',
      lines: [
        `Streak of ${n} · speed bonus ${bonusSum} points`,
        ...(lost ? [`Ended on: ${lost.b.title} (${lost.b.value} ${lost.b.unit}) vs ${lost.a.title} (${lost.a.value} ${lost.a.unit})`] : []),
      ],
      shareText: `Higher or Lower: a streak of ${n} (${score.toLocaleString('en-US')} points) on TFT numbers – can you beat it? #TFTArcade`,
      onReplay: start,
    });
  }

  document.addEventListener('arcade:restart', start);
  document.addEventListener('keydown', e => {
    if (stage.hidden || e.altKey || e.ctrlKey || e.metaKey || A.typing(e)) return;
    if (state === 'play' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); answer(e.key === 'ArrowUp'); }
    else if (state === 'start' && e.key === 'Enter' && !e.target.closest('button, a, dialog')) { e.preventDefault(); start(); }
  });

  intro();
})();
