// TFT Arcade – Challenge „Trait Puzzle“: Ziel-Traits mit genau N Einheiten aktivieren (z. B. 4 Slayer + 3 Rock mit 5 Einheiten).
// Sechs Rätsel, vom Zwei-Trait-Board bis zu drei Traits, die sich Champions teilen müssen. N ist immer das Minimum – ohne
// Überschneidungen geht es nicht. Lösbarkeit und Minimum werden beim Erzeugen über die Trait-Kombinationen der Auswahl berechnet.
// Die Karten zeigen keine Traits; die Ziele oben zählen live mit. Modi: „Ranked“ (60 s pro Rätsel) und „Training“ (ohne Uhr).
// Daten: window.TFT_ARCADE_CHAMPIONS (daten/champions.js) · Rahmen: window.Arcade (arcade.js)
(function () {
  'use strict';

  const stage = document.getElementById('spielflaeche');
  const data = window.TFT_ARCADE_CHAMPIONS, A = window.Arcade;
  if (!stage || !data || !data.traits || !A) return;
  const esc = A.esc;

  // Rätsel: k = Anzahl Ziel-Traits, save = so viele Plätze muss man mindestens durch Überschneidungen sparen
  const PUZZLES = [{ k: 2, save: 0 }, { k: 2, save: 1 }, { k: 2, save: 1 }, { k: 3, save: 1 }, { k: 3, save: 2 }, { k: 3, save: 2 }];
  const LIMIT_MS = 60000, P_SOLVE = 100, P_SEC = 3, DECOYS = 3, MAX_POOL = 18;

  const champs = data.champions.filter(c => c.traits.length);
  const byId = Object.fromEntries(champs.map(c => [c.id, c]));
  const has = (c, name) => c.traits.some(([n]) => n === name);
  const traits = data.traits.map(t => ({ ...t, members: t.champs.filter(id => byId[id]).map(id => byId[id]) }))
    .filter(t => t.bp.length >= 2 && t.members.length >= 3);

  // kleinstes Board, das alle Ziele erfüllt – über die Trait-Kombination („Signatur“) jedes Champions der Auswahl
  function solve(goals, pool) {
    const k = goals.length, groups = {};
    pool.forEach(c => { let s = 0; goals.forEach((g, i) => { if (has(c, g.name)) s |= 1 << i; }); if (s) (groups[s] = groups[s] || []).push(c); });
    const sigs = Object.keys(groups).map(Number);
    let best = null;
    const pick = (i, taken, size) => {
      if (best && size >= best.size) return;
      const need = goals.map((g, gi) => g.need - sigs.reduce((sum, s, si) => sum + ((s >> gi) & 1) * (taken[si] || 0), 0));
      if (need.every(x => x <= 0)) { best = { size, taken: taken.slice() }; return; }
      if (i >= sigs.length) return;
      for (let x = Math.min(groups[sigs[i]].length, 8); x >= 0; x--) { taken[i] = x; pick(i + 1, taken, size + x); }
      taken[i] = 0;
    };
    pick(0, [], 0);
    if (!best) return null;
    const board = sigs.flatMap((s, si) => groups[s].slice(0, best.taken[si] || 0));
    return { size: best.size, board, k };
  }

  function makePuzzle(spec, usedNames) {
    for (let tries = 0; tries < 400; tries++) {
      const first = A.shuffle(traits.filter(t => !usedNames.has(t.name)))[0] || A.shuffle(traits)[0];
      const chosen = [first];
      while (chosen.length < spec.k) {
        const near = traits.filter(t => !chosen.includes(t) && t.members.some(m => chosen.some(ct => has(m, ct.name))));
        if (!near.length) break;
        chosen.push(A.shuffle(near)[0]);
      }
      if (chosen.length < spec.k) continue;
      const goals = chosen.map(t => {
        const ok = t.bp.filter(b => b >= 2 && b <= t.members.length);
        const opts = spec.k === 3 ? ok.slice(0, 2) : ok.slice(0, 3);
        return opts.length ? { name: t.name, icon: t.icon, need: A.shuffle(opts)[0] } : null;
      });
      if (goals.some(g => !g)) continue;
      const members = [...new Set(chosen.flatMap(t => t.members))];
      if (members.length > MAX_POOL) continue;
      const res = solve(goals, members);
      if (!res) continue;
      const sum = goals.reduce((s, g) => s + g.need, 0);
      if (res.size < 3 || res.size > 8 || sum - res.size < spec.save) continue;
      const decoys = A.shuffle(champs.filter(c => !members.includes(c))).slice(0, DECOYS);
      chosen.forEach(t => usedNames.add(t.name));
      return { goals, size: res.size, solution: res.board, pool: [...members, ...decoys].sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'en')) };
    }
    return null;
  }

  let state = 'start', puzzles = [], idx = 0, score = 0, solved = 0, board = [], startedAt = 0, timer = null, raf = null, ui = {};
  const training = () => !A.isRanked(A.currentMode());
  const hex = c => `<span class="cm-hex cost-${c.cost}"><span class="cm-hex-in"><img src="${A.asset(c.img)}" alt=""></span></span><span class="cm-name">${esc(c.name)}</span>`;

  function stop() { clearTimeout(timer); cancelAnimationFrame(raf); }

  function intro() {
    stop();
    state = 'start';
    const t = training();
    stage.innerHTML = `<div class="game-intro">
      <p class="game-kicker">${t ? 'Training · no clock · unranked' : `Ranked · ${PUZZLES.length} puzzles · ${LIMIT_MS / 1000} s each`}</p>
      <h2 class="game-title">Trait Puzzle</h2>
      <div class="tp-preview" aria-hidden="true"><b>4</b><span>+</span><b>3</b><span>=</span><b class="is-q">5</b></div>
      <p class="game-text">Activate the target traits with exactly the number of units given. There’s never room to spare, so you need champions who count for two traits at once. The cards don’t show traits – the targets count along as you place units.${t ? ' <b>Training doesn’t count for the leaderboard – switch to Ranked for a high score.</b>' : ''}</p>
      <button class="btn btn-gold btn-lg" type="button" data-game-start>Let’s go</button>
    </div>`;
    stage.querySelector('[data-game-start]').addEventListener('click', start);
  }

  function start() {
    stop();
    const used = new Set();
    puzzles = PUZZLES.map(s => makePuzzle(s, used)).filter(Boolean);
    idx = 0; score = 0; solved = 0;
    state = 'play';
    stage.innerHTML = `<div class="sm tp">
      <div class="hud">
        <div class="hud-side">
          <span class="hud-pill">Puzzle <b data-tp-n>1</b><i>/ ${puzzles.length}</i></span>
          <ol class="game-dots" aria-hidden="true">${puzzles.map(() => '<li></li>').join('')}</ol>
        </div>
        <span class="hud-pill hud-score">Points <b data-tp-score>0</b></span>
        <div class="hud-side"></div>
      </div>
      <div class="hud-bar" aria-hidden="true"${training() ? ' hidden' : ''}><span data-tp-bar></span></div>
      <div class="tp-goal" data-tp-goal></div>
      <div class="cm-board tp-board">
        <ul class="tp-targets" data-tp-targets aria-label="Target traits"></ul>
        <ol class="cm-hexes" data-tp-hexes aria-label="Board"></ol>
      </div>
      <p class="game-msg" data-tp-msg aria-live="polite"></p>
      <div class="cm-options" data-tp-pool role="group" aria-label="Champions to choose from"></div>
      <div class="sm-cta">
        <button class="btn btn-gold sm-action" type="button" data-tp-action></button>
        <p class="sm-hint" data-tp-hint></p>
      </div>
    </div>`;
    const q = s => stage.querySelector(s);
    ui = { n: q('[data-tp-n]'), score: q('[data-tp-score]'), bar: q('[data-tp-bar]'), goal: q('[data-tp-goal]'), targets: q('[data-tp-targets]'), hexes: q('[data-tp-hexes]'),
      msg: q('[data-tp-msg]'), pool: q('[data-tp-pool]'), action: q('[data-tp-action]'), hint: q('[data-tp-hint]'), dots: [...stage.querySelectorAll('.game-dots li')] };
    ui.action.addEventListener('click', () => { if (state === 'play') giveUp(); else if (state === 'reveal') next(); });
    show();
  }

  function show() {
    const p = puzzles[idx];
    board = [];
    state = 'play';
    ui.n.textContent = idx + 1;
    ui.dots.forEach((d, i) => d.classList.toggle('is-now', i === idx));
    ui.goal.innerHTML = `<h2 class="sm-title">${p.goals.map(g => `${g.need} ${esc(g.name)}`).join(' + ')}</h2><p class="sm-sub">with exactly <b>${p.size}</b> units</p>`;
    ui.pool.innerHTML = p.pool.map(c => `<button class="cm-opt" type="button" data-id="${c.id}">${hex(c)}</button>`).join('');
    ui.pool.querySelectorAll('.cm-opt').forEach(b => b.addEventListener('click', () => toggle(b.dataset.id)));
    ui.msg.className = 'game-msg';
    ui.msg.textContent = 'Pick champions from below. Click a unit on the board to take it off.';
    ui.action.textContent = 'Give up';
    ui.action.classList.add('btn-ghost'); ui.action.classList.remove('btn-gold');
    ui.hint.textContent = '';
    render();
    A.sound('flip');
    startedAt = performance.now();
    if (!training()) {
      const me = idx;
      timer = setTimeout(() => { if (state === 'play' && idx === me) end(false, true); }, LIMIT_MS);
      tick();
    }
  }

  function tick() {
    cancelAnimationFrame(raf);
    let lastSec = null;
    const step = () => {
      if (state !== 'play') return;
      const left = Math.max(0, LIMIT_MS - (performance.now() - startedAt)), s = Math.ceil(left / 1000);
      ui.bar.style.transform = `scaleX(${left / LIMIT_MS})`;
      ui.bar.parentElement.classList.toggle('is-hurry', left < 15000);
      if (s !== lastSec) { if (s <= 3 && s > 0 && lastSec !== null) A.sound('tick'); lastSec = s; }
      if (left > 0) raf = requestAnimationFrame(step);
    };
    step();
  }

  const count = (list, name) => list.filter(c => has(c, name)).length;

  function render(final) {
    const p = puzzles[idx], list = board.map(id => byId[id]);
    ui.targets.innerHTML = p.goals.map(g => {
      const k = count(list, g.name), done = k >= g.need;
      return `<li class="tp-target${done ? ' is-done' : ''}"><span class="qz-trait">${g.icon ? `<img src="${A.asset(g.icon)}" alt="">` : ''}</span><span class="tp-tname">${esc(g.name)}</span><b>${k}<i>/ ${g.need}</i></b></li>`;
    }).join('');
    ui.hexes.innerHTML = Array.from({ length: p.size }, (_, i) => {
      const c = list[i];
      return c
        ? `<li><button class="cm-slot is-pick" type="button" data-id="${c.id}" aria-label="${esc(c.name)} – take off the board"${final ? ' disabled' : ''}>${hex(c)}</button></li>`
        : `<li><span class="cm-slot is-empty" aria-hidden="true"><span class="cm-hex"><span class="cm-hex-in"></span></span><span class="cm-name">&nbsp;</span></span></li>`;
    }).join('');
    if (!final) ui.hexes.querySelectorAll('.cm-slot.is-pick').forEach(b => b.addEventListener('click', () => toggle(b.dataset.id)));
    ui.pool.querySelectorAll('.cm-opt').forEach(b => b.classList.toggle('is-chosen', board.includes(b.dataset.id)));
  }

  function toggle(id) {
    if (state !== 'play') return;
    const p = puzzles[idx];
    if (board.includes(id)) board = board.filter(x => x !== id);
    else if (board.length < p.size) board.push(id);
    else { ui.msg.className = 'game-msg is-near'; ui.msg.textContent = 'The board is full – click a unit on the board to swap it out.'; return; }
    A.sound('click');
    render();
    const list = board.map(x => byId[x]);
    const ok = p.goals.every(g => count(list, g.name) >= g.need);
    if (board.length === p.size && ok) return end(true);
    ui.msg.className = 'game-msg' + (board.length === p.size ? ' is-near' : '');
    ui.msg.textContent = board.length === p.size ? 'Board full, but not every target is active yet – swap someone out.' : `${p.size - board.length} ${p.size - board.length === 1 ? 'slot' : 'slots'} left.`;
  }

  function giveUp() { if (state === 'play') end(false, false); }

  function end(ok, timeUp) {
    if (state !== 'play') return;
    state = 'reveal';
    stop();
    ui.bar.parentElement.classList.remove('is-hurry');
    const p = puzzles[idx], left = Math.max(0, LIMIT_MS - (performance.now() - startedAt));
    let pts = 0;
    if (ok) { solved++; pts = P_SOLVE + (training() ? 0 : P_SEC * Math.floor(left / 1000)); score += pts; }
    else board = p.solution.map(c => c.id);   // eine mögliche Lösung zeigen
    render(true);
    ui.pool.querySelectorAll('.cm-opt').forEach(b => { b.disabled = true; });
    ui.hexes.className = 'cm-hexes ' + (ok ? 'is-solved' : 'is-solution');
    ui.dots[idx].classList.add(ok ? 'is-ok' : 'is-bad');
    ui.score.textContent = score.toLocaleString('en-US');
    ui.msg.className = 'game-msg ' + (ok ? 'is-ok' : 'is-bad');
    ui.msg.textContent = ok ? `Solved! +${pts} points` : `${timeUp ? 'Time’s up' : 'Given up'} – here’s one way to do it.`;
    A.sound(ok ? 'win' : 'bad');
    const last = idx + 1 >= puzzles.length;
    ui.action.textContent = last ? 'See results' : 'Next puzzle';
    ui.action.classList.remove('btn-ghost'); ui.action.classList.add('btn-gold');
    ui.hint.textContent = last ? '' : 'Enter works too.';
    ui.action.focus({ preventScroll: true });
  }

  function next() {
    if (state !== 'reveal') return;
    idx++;
    if (idx < puzzles.length) show(); else finish();
  }

  function finish() {
    state = 'done';
    stop();
    const n = puzzles.length;
    A.finishRound({
      value: score,
      title: solved === n ? 'Puzzle master!' : solved >= n * .6 ? 'Great solving!' : solved >= 2 ? 'Not bad at all!' : 'There’s room to improve!',
      lines: [`${solved} of ${n} puzzles solved`],
      shareText: `Trait Puzzle: ${solved}/${n} TFT trait puzzles solved, ${score.toLocaleString('en-US')} points – can you activate them all? #TFTArcade`,
      onReplay: start,
    });
  }

  document.addEventListener('arcade:mode', intro);
  document.addEventListener('arcade:restart', start);
  document.addEventListener('keydown', e => {
    if (stage.hidden || e.key !== 'Enter' || A.typing(e) || (e.target.closest && e.target.closest('button, a, summary, dialog'))) return;
    if (state === 'reveal') { e.preventDefault(); next(); }
    else if (state === 'start') { e.preventDefault(); start(); }
  });

  intro();
})();
