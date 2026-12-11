// TFT Arcade – Challenge „Name Them All“: alle Champions eines Traits (oder des ganzen Sets) aus dem Kopf eintippen, bevor die Zeit abläuft.
// Modi: „Traits“ (fünf Traits nacheinander, Zeit je nach Größe) und „All Champions“ (das ganze Set in einer Runde). Beide gewertet.
// Eingabe ohne Vorschläge: Ein Name zählt, sobald er vollständig dasteht (Groß-/Kleinschreibung, Akzente und Sonderzeichen egal,
// dazu Kurzformen wie „TF“, „MF“, „Mundo“ oder „Akali“). Plätze zeigen nur die Kostenfarbe, aufgedeckt wird beim Treffer.
// Daten: window.TFT_ARCADE_CHAMPIONS (daten/champions.js) · Rahmen: window.Arcade (arcade.js)
(function () {
  'use strict';

  const stage = document.getElementById('spielflaeche');
  const data = window.TFT_ARCADE_CHAMPIONS, A = window.Arcade;
  if (!stage || !data || !data.traits || !A) return;
  const esc = A.esc;

  const TRAIT_ROUNDS = 5, BASE_MS = 8000, PER_CHAMP_MS = 4000;    // Traits: 8 s + 4 s je Champion
  const ALL_MS = 360000;                                           // All Champions: 6 Minuten
  const P_CHAMP = 100, P_COMPLETE = 100, P_SEC = 5;                // je Treffer · Bonus für alle · je übrige Sekunde (nur wenn komplett)

  const champs = data.champions.filter(c => c.traits.length).slice().sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'en'));
  const byId = Object.fromEntries(champs.map(c => [c.id, c]));
  const groups = data.traits.map(t => ({ ...t, members: t.champs.filter(id => byId[id]).map(id => byId[id]).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'en')) }))
    .filter(t => t.members.length >= 4 && !/collab/i.test(t.name));   // Collab: wechselnde Champions je Partie

  // ───────── Namen erkennen ─────────
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
  const SHORT = { tf: 'twisted-fate', mf: 'miss-fortune', mundo: 'dr-mundo', nunu: 'nunu-willump', willump: 'nunu-willump', tibbers: 'tibbers' };
  const aliases = {};   // Schreibweise → Liste von Champion-ids
  const addAlias = (k, id) => { if (k) (aliases[k] = aliases[k] || []).includes(id) || aliases[k].push(id); };
  const firstWords = {};
  champs.forEach(c => { const w = norm(c.name.split(/[\s(]/)[0]); firstWords[w] = (firstWords[w] || 0) + 1; });
  champs.forEach(c => {
    addAlias(norm(c.name), c.id);
    addAlias(norm(c.name.replace(/\(.*?\)/g, '')), c.id);               // „Akali“ für beide Akalis
    const w = norm(c.name.split(/[\s(]/)[0]);
    if (w.length >= 3 && (firstWords[w] === 1 || /\(/.test(c.name))) addAlias(w, c.id);   // „Renata“, „Lee“
  });
  Object.entries(SHORT).forEach(([k, id]) => { if (byId[id]) addAlias(k, id); });
  const lookup = s => aliases[norm(s)] || [];

  let state = 'start', rounds = [], round = 0, score = 0, found = new Set(), targets = [], limit = 0, startedAt = 0;
  let totals = { found: 0, all: 0, complete: 0 }, missedNames = [], timer = null, raf = null, ui = {};
  const allMode = () => A.currentMode() === 'all';
  const secWord = s => s === 1 ? '1 second' : `${s} seconds`;
  const fmt = ms => { const s = Math.ceil(ms / 1000); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s); };

  function stop() { clearTimeout(timer); cancelAnimationFrame(raf); }

  // ───────── Startbildschirm ─────────
  function intro() {
    stop();
    state = 'start';
    const all = allMode();
    const sample = A.shuffle(groups)[0];
    stage.innerHTML = `<div class="game-intro">
      <p class="game-kicker">${all ? `All Champions · ${champs.length} names · Set ${esc(data.set)}` : `${TRAIT_ROUNDS} traits · Set ${esc(data.set)}`}</p>
      <h2 class="game-title">Name Them All</h2>
      <ol class="nt-preview" aria-hidden="true">${(all ? [1, 2, 3, 4, 5] : sample.members.slice(0, 5).map(c => c.cost)).map((k, i) => `<li class="cost-${k}" style="--i:${i}">?</li>`).join('')}</ol>
      <p class="game-text">${all
        ? `Type every champion of the set from memory – you have ${ALL_MS / 60000} minutes. A name counts as soon as it’s spelled out, no Enter needed. The slots only show the cost color.`
        : `Five traits, one after another: type every champion who has the trait before the clock runs out. A name counts as soon as it’s spelled out, no Enter needed. The slots only show the cost color.`}</p>
      <button class="btn btn-gold btn-lg" type="button" data-game-start>Let’s go</button>
    </div>`;
    stage.querySelector('[data-game-start]').addEventListener('click', start);
  }

  // ───────── Spiel ─────────
  function start() {
    stop();
    rounds = allMode()
      ? [{ name: 'Every champion', members: champs, ms: ALL_MS, all: true }]
      : A.shuffle(groups).slice(0, TRAIT_ROUNDS).sort((a, b) => a.members.length - b.members.length)
        .map(t => ({ name: t.name, icon: t.icon, bp: t.bp, members: t.members, ms: BASE_MS + PER_CHAMP_MS * t.members.length }));
    round = 0; score = 0; totals = { found: 0, all: 0, complete: 0 }; missedNames = [];
    state = 'play';
    const n = rounds.length;
    stage.innerHTML = `<div class="sm nt${allMode() ? ' is-all' : ''}">
      <div class="hud">
        <div class="hud-side">
          ${n > 1 ? `<span class="hud-pill">Trait <b data-nt-round>1</b><i>/ ${n}</i></span>` : ''}
          <span class="hud-pill">Found <b data-nt-count>0</b><i data-nt-total></i></span>
        </div>
        <span class="hud-pill hud-score">Points <b data-nt-score>0</b></span>
        <div class="hud-side"><span class="hud-pill nt-clock"><b data-nt-clock></b></span></div>
      </div>
      <div class="hud-bar" aria-hidden="true"><span data-nt-timer></span></div>
      <div class="sm-head nt-head" data-nt-head></div>
      <div class="nt-slots" data-nt-slots aria-label="Champions to find"></div>
      <div class="nt-type">
        <input class="cr-input nt-input" data-nt-input type="text" placeholder="Type a champion …" aria-label="Type a champion" autocomplete="off" autocapitalize="off" spellcheck="false">
        <button class="btn btn-ghost nt-giveup" type="button" data-nt-giveup>Give up</button>
      </div>
      <p class="game-msg" data-nt-msg aria-live="polite"></p>
      <div class="sm-cta" data-nt-cta hidden>
        <button class="btn btn-gold sm-action" type="button" data-nt-next></button>
        <p class="sm-hint">Enter works too.</p>
      </div>
    </div>`;
    const q = s => stage.querySelector(s);
    ui = { round: q('[data-nt-round]'), count: q('[data-nt-count]'), total: q('[data-nt-total]'), score: q('[data-nt-score]'), clock: q('[data-nt-clock]'),
      timer: q('[data-nt-timer]'), head: q('[data-nt-head]'), slots: q('[data-nt-slots]'), input: q('[data-nt-input]'), giveup: q('[data-nt-giveup]'),
      msg: q('[data-nt-msg]'), cta: q('[data-nt-cta]'), next: q('[data-nt-next]') };
    ui.input.addEventListener('input', onInput);
    ui.input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } });
    ui.giveup.addEventListener('click', () => { if (state === 'play') endRound(false); });
    ui.next.addEventListener('click', next);
    newRound();
  }

  const slot = (c, cls = '') => `<li class="nt-slot cost-${c.cost} ${cls}" data-id="${c.id}"><span class="cm-hex"><span class="cm-hex-in">${cls.includes('is-shown') ? `<img src="${A.asset(c.img)}" alt="">` : '<i>?</i>'}</span></span><span class="cm-name">${cls.includes('is-shown') ? esc(c.name) : '&nbsp;'}</span></li>`;

  function newRound() {
    const r = rounds[round];
    targets = r.members; found = new Set(); limit = r.ms;
    state = 'play';
    if (ui.round) ui.round.textContent = round + 1;
    ui.count.textContent = '0';
    ui.total.textContent = `/ ${targets.length}`;
    ui.head.innerHTML = r.all
      ? `<h2 class="sm-title">Name every champion!</h2><p class="sm-sub">${champs.length} champions, sorted by cost.</p>`
      : `<div class="nt-trait"><span class="qz-trait">${r.icon ? `<img src="${A.asset(r.icon)}" alt="">` : ''}</span><div><h2 class="sm-title">${esc(r.name)}</h2><p class="sm-sub">${targets.length} champions · breakpoints ${r.bp.join(' · ')}</p></div></div>`;
    if (r.all) {
      ui.slots.innerHTML = [1, 2, 3, 4, 5].map(k => {
        const list = targets.filter(c => c.cost === k);
        return list.length ? `<div class="nt-row"><span class="nt-cost cost-${k}">${k}<small>gold</small></span><ol>${list.map(c => slot(c)).join('')}</ol></div>` : '';
      }).join('');
    } else ui.slots.innerHTML = `<ol>${targets.map(c => slot(c)).join('')}</ol>`;
    ui.slots.className = 'nt-slots is-deal';
    ui.input.value = ''; ui.input.disabled = false; ui.giveup.disabled = false;
    ui.cta.hidden = true;
    ui.msg.className = 'game-msg';
    ui.msg.textContent = r.all ? 'Start anywhere – every correct name lights up its slot.' : `Who has ${r.name}?`;
    ui.timer.style.transform = 'scaleX(1)';
    ui.timer.parentElement.classList.remove('is-hurry');
    A.sound('flip');
    ui.input.focus({ preventScroll: true });
    startedAt = performance.now();
    const rr = round;
    timer = setTimeout(() => { if (state === 'play' && round === rr) endRound(false, true); }, limit);
    tick();
  }

  function tick() {
    cancelAnimationFrame(raf);
    let lastSec = null;
    const step = () => {
      if (state !== 'play') return;
      const left = Math.max(0, limit - (performance.now() - startedAt)), s = Math.ceil(left / 1000);
      ui.timer.style.transform = `scaleX(${left / limit})`;
      ui.timer.parentElement.classList.toggle('is-hurry', left < Math.min(limit / 4, 15000));
      if (s !== lastSec) { ui.clock.textContent = fmt(left); if (s <= 3 && s > 0 && lastSec !== null) A.sound('tick'); lastSec = s; }
      if (left > 0) raf = requestAnimationFrame(step);
    };
    step();
  }

  // Treffer: Name steht vollständig da und gehört zu einem noch offenen Platz.
  // Ist er zugleich der Anfang eines anderen offenen Namens („Vi“ → „Viego“), zählt er erst nach einer kurzen Tipp-Pause oder mit Enter.
  let pending = null;
  const openHit = v => lookup(v).find(id => !found.has(id) && targets.some(c => c.id === id));
  const isPrefix = v => { const k = norm(v); return k && Object.keys(aliases).some(a => a.length > k.length && a.startsWith(k) && aliases[a].some(id => !found.has(id) && targets.some(c => c.id === id) && !lookup(v).includes(id))); };
  function onInput() {
    clearTimeout(pending);
    if (state !== 'play') return;
    const v = ui.input.value, hit = openHit(v);
    if (!hit) return;
    if (!isPrefix(v)) return reveal(hit);
    pending = setTimeout(() => { if (state === 'play' && ui.input.value === v) reveal(hit); }, 900);
  }

  // Enter: Treffer sofort zählen, sonst sagen, warum es nicht zählt (kein Abzug)
  function onEnter() {
    if (state !== 'play') { if (state === 'reveal') next(); return; }
    clearTimeout(pending);
    const hit = openHit(ui.input.value);
    if (hit) return reveal(hit);
    const v = ui.input.value.trim();
    if (!v) return;
    const ids = lookup(v);
    ui.msg.className = 'game-msg is-bad';
    if (!ids.length) ui.msg.textContent = `“${v}” isn’t a champion of this set.`;
    else if (ids.some(id => found.has(id))) { ui.msg.className = 'game-msg is-near'; ui.msg.textContent = `${byId[ids[0]].name} is already on the list.`; }
    else ui.msg.textContent = `${byId[ids[0]].name} isn’t ${rounds[round].name}.`;
    ui.input.value = '';
    ui.input.parentElement.classList.remove('is-shake'); void ui.input.offsetWidth; ui.input.parentElement.classList.add('is-shake');
    A.sound('bad');
  }

  function reveal(id) {
    found.add(id);
    const c = byId[id], li = ui.slots.querySelector(`[data-id="${id}"]`);
    if (li) li.outerHTML = slot(c, 'is-shown is-hit');
    ui.input.value = '';
    score += P_CHAMP;
    ui.score.textContent = score.toLocaleString('en-US');
    ui.count.textContent = found.size;
    ui.msg.className = 'game-msg is-ok';
    ui.msg.textContent = `${c.name}! +${P_CHAMP}`;
    A.sound('ok');
    if (found.size === targets.length) endRound(true);
  }

  // complete = alle gefunden · timeUp = Uhr abgelaufen (sonst aufgegeben)
  function endRound(complete, timeUp) {
    if (state !== 'play') return;
    state = 'reveal';
    stop();
    clearTimeout(pending);
    const left = Math.max(0, limit - (performance.now() - startedAt));
    ui.timer.parentElement.classList.remove('is-hurry');
    ui.input.disabled = true; ui.giveup.disabled = true; ui.input.blur();
    const missed = targets.filter(c => !found.has(c.id));
    missed.forEach(c => { const li = ui.slots.querySelector(`[data-id="${c.id}"]`); if (li) li.outerHTML = slot(c, 'is-shown is-missed'); });
    let bonus = 0;
    if (complete) { bonus = P_COMPLETE + P_SEC * Math.floor(left / 1000); score += bonus; totals.complete++; }
    totals.found += found.size; totals.all += targets.length;
    if (!rounds[round].all) missedNames.push(...missed.map(c => c.name));
    else missedNames = missed.map(c => c.name);
    ui.score.textContent = score.toLocaleString('en-US');
    ui.msg.className = 'game-msg ' + (complete ? 'is-ok' : found.size >= targets.length * .6 ? 'is-near' : 'is-bad');
    ui.msg.textContent = complete
      ? `All ${targets.length} found! +${bonus} bonus (${secWord(Math.floor(left / 1000))} left)`
      : `${timeUp ? 'Time’s up' : 'Given up'} – ${found.size} of ${targets.length} found. The missing ones are marked in red.`;
    A.sound(complete ? 'win' : 'bad');
    const last = round + 1 >= rounds.length;
    ui.next.textContent = last ? 'See results' : 'Next trait';
    ui.cta.hidden = false;
    ui.next.focus({ preventScroll: true });
  }

  function next() {
    if (state !== 'reveal') return;
    round++;
    if (round < rounds.length) newRound(); else finish();
  }

  function finish() {
    state = 'done';
    stop();
    const share = totals.all ? totals.found / totals.all : 0, all = allMode();
    const title = share === 1 ? 'You named them all!' : share >= .8 ? 'Great memory!' : share >= .5 ? 'Not bad at all!' : 'There’s room to improve!';
    const miss = missedNames.slice(0, 8);
    A.finishRound({
      value: score,
      title,
      lines: [
        all ? `${totals.found} of ${totals.all} champions named` : `${totals.found} of ${totals.all} champions named · ${totals.complete} of ${rounds.length} traits complete`,
        ...(miss.length ? [`Missed: ${miss.join(', ')}${missedNames.length > miss.length ? ` and ${missedNames.length - miss.length} more` : ''}`] : []),
      ],
      shareText: all
        ? `Name Them All: ${totals.found}/${totals.all} TFT champions from memory, ${score.toLocaleString('en-US')} points – how many can you name? #TFTArcade`
        : `Name Them All: ${score.toLocaleString('en-US')} points, ${totals.complete}/${rounds.length} traits complete – can you name every champion? #TFTArcade`,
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
