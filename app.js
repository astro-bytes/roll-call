// Roll Call's own screens. The connections and common screens are in core.js, and the rules are in game.js.
"use strict";
const APP = {
  key: 'roll', name: 'Roll Call', least: 1, ordered: true,
  note: "Unofficial. Not affiliated with or endorsed by Hasbro or Yahtzee.",
  turn: s => s.phase === 'play' && s.turn ? { now: s.turn, next: seatAfter(s, s.turn), label: 'Rolling now' } : null,
  invite: 'Join our dice game on Roll Call!',
  lastStep: 'Roll real dice, tap in what you got, then pick a box.',
  describe: o => `13 rounds. ${o.extras ? 'Extra 5 of a kind scores +100 each.' : 'No extra 5 of a kind points.'}`,
  enterFor: id => { helping = id; drawTheirs(); openPanel('theirCard'); },
};

const rolls = {};       // the dice tapped in so far, by player
let helping = null;     // the player whose card the host has open
let cheered = '';

const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
function face(n) {
  const die = el('span', null, 'die');
  for (const spot of PIPS[n]) { const pip = el('i'); pip.style.gridArea = `${Math.ceil(spot / 3)} / ${(spot - 1) % 3 + 1}`; die.append(pip); }
  return die;
}
function button(cls, label, content, onclick, off) {
  const b = el('button', null, cls); b.type = 'button';
  if (label) b.setAttribute('aria-label', label);
  b.append(...[content].flat().filter(x => x != null)); b.onclick = onclick; b.disabled = !!off;
  return b;
}

// Draws the dice, the number keys and the 13 boxes for one player.
function drawCard(box, p, redraw) {
  const s = state, dice = rolls[p.id] || (rolls[p.id] = []), full = p.used === 13 || s.phase === 'over', cut = !room && !link;
  const ready = dice.length === 5, fits = ready ? Game.choices(s.opts, p.card, dice) : {}, out = [];
  if (!full) {
    const row = el('div', null, 'dice');
    for (let i = 0; i < 5; i++) row.append(button(dice[i] ? '' : 'empty', dice[i] ? `Remove the ${dice[i]}` : `Die ${i + 1}, empty`, dice[i] ? face(dice[i]) : null, () => { dice.splice(i, 1); redraw(); }, !dice[i]));
    row.append(button('clear', null, 'Clear', () => { dice.length = 0; redraw(); }, !dice.length));
    const keys = el('div', null, 'keys');
    for (let n = 1; n <= 6; n++) keys.append(button('gold', `Add a ${n}`, face(n), () => { dice.push(n); redraw(); }, ready));
    out.push(row, keys);
  }
  const card = el('div', null, 'card');
  const draw = ([key, name]) => {
    const used = p.card[key] != null, fit = key in fits;
    card.append(button(used ? 'used' : fit && fits[key] ? 'open fit' : 'open', used ? `${name}, ${p.card[key]}` : fit ? `Use ${name} for ${fits[key]}` : name,
      [el('span', name), el('b', used ? p.card[key] : fit ? fits[key] : '')],
      () => {
        if (!ready) return showError('Tap in all five dice first.');
        const roll = [...dice]; dice.length = 0;
        act('score', { id: p.id, box: key, dice: roll });
        if (p.id !== s.me) $('theirCard').close();
      }, used || full || cut || (ready && !fit)));
  };
  Game.UPPER.forEach(draw);
  const bonus = el('div', null, 'sum'), done = p.parts.upper >= Game.TARGET;
  bonus.append(el('span', done ? 'Bonus' : `Bonus at ${Game.TARGET}`), el('b', done ? '+' + Game.BONUS : `${p.parts.upper}`));
  card.append(bonus);
  Game.LOWER.forEach(draw);
  out.push(card);
  // Keep keyboard focus on the same control after a redraw.
  const at = [...box.querySelectorAll('button')].indexOf(document.activeElement);
  box.replaceChildren(...out);
  if (at >= 0) box.querySelectorAll('button')[at]?.focus({ preventScroll: true });
}

function newsLine(s, me) {
  if (s.phase === 'over') {
    const names = s.players.filter(p => p.won).map(p => p.name), top = s.players.find(p => p.won);
    return `${list(names)} ${names.length > 1 ? 'tie' : 'wins'} with ${top.score.toLocaleString()}!`;
  }
  const next = s.players.find(p => p.id === s.turn), n = s.news, p = n && s.players.find(x => x.id === n.who);
  if (n?.five && !n.undo && p) return `5 of a kind for ${p.id === s.me ? 'you' : p.name}${n.extra ? ', +100' : ''}!`;
  return s.turn === s.me ? 'Your turn to roll!' : me.used === 13 ? 'Your card is full.' : `${next.name}'s turn`;
}

function noteFor(s, p) {
  const notes = [];
  if (s.phase === 'lobby') { if (p.id === s.host) notes.push('Host'); if (p.noPhone) notes.push('No phone'); }
  else if (s.phase === 'play') {
    // With a full table, only say who's rolling, so every tile stays one line tall.
    if (s.players.length > 4) { if (canActFor(s, p)) notes.push(`${p.score}`); else if (p.id === s.turn) notes.push('Rolling'); if (!p.online) notes.push('Offline'); return notes.join(', '); }
    const last = s.news && s.news.who === p.id && !s.news.undo ? `${Game.NAMES[s.news.box]}, ${s.news.points}` : '';
    notes.push(canActFor(s, p) ? `${p.score} pts` : last || `Box ${p.used} of 13`);
    if (p.id === s.turn) notes[0] = canActFor(s, p) ? `${p.score} pts, rolls` : 'Rolling';
  } else if (p.parts.bonus) notes.push('Got the bonus');
  if (!p.online) notes.push('Offline');
  return notes.join(', ');
}

function drawPlayers(s) {
  const over = s.phase === 'over', lobby = s.phase === 'lobby';
  const shown = over ? [...s.players].sort((a, b) => b.score - a.score) : s.players;
  $('listTitle').textContent = editing ? 'Seating order' : lobby ? `Players (${s.players.length})` : over ? 'Final scores' : 'Scores';
  $('tally').textContent = '';
  $('players').className = editing ? 'edit' : s.phase === 'play' ? 'snug' : '';
  $('players').replaceChildren(...shown.map((p, i) => {
    const gold = over ? p.won : s.phase === 'play' && p.id === s.turn && !editing;
    const li = el('li', null, 'p' + (p.id === s.me ? ' me' : '') + (gold ? ' done' : '')), who = el('div', null, 'who'), note = noteFor(s, p);
    who.append(el('span', nameOf(s, p), 'n'));
    if (note) who.append(el('small', note));
    li.append(who); li.dataset.face = p.id;
    if (editing) editButtons(li, s, p, i, shown.length);
    else if (canActFor(s, p) && s.phase === 'play') {
      const b = el('button', 'Roll', 'proxy');
      b.dataset.enter = p.id; b.setAttribute('aria-label', `Enter a roll for ${p.name}`);
      li.append(b);
    } else if (!lobby) li.append(el('b', p.score.toLocaleString()));
    return li;
  }));
}

function render() {
  const s = state;
  if (!s) return;
  const me = s.players.find(p => p.id === s.me), host = s.host === s.me;
  if (!host || s.phase === 'over') editing = false;
  drawPlayers(s);
  if ($('rules').open) drawRules();
  if ($('sheet').open) drawSheet();
  if ($('theirCard').open) { if (s.phase === 'play' && s.players.some(p => p.id === helping)) drawTheirs(); else $('theirCard').close(); }
  const undo = s.phase === 'play' ? me.used > 0 : host && s.phase === 'over';
  if (!drawShell(s, { title: s.phase === 'over' ? 'Final scores' : `Round ${s.round} of 13`, undo, sheet: s.players.some(p => p.used) })) return;
  // During play your score is on your own tile below, which leaves room for the whole table on one screen.
  $('finalStats').hidden = s.phase !== 'over'; $('myCard').hidden = s.phase === 'over';
  $('mine').textContent = me.score.toLocaleString();
  $('top').textContent = me.parts.bonus ? '+' + Game.BONUS : `${me.parts.upper}/${Game.TARGET}`;
  $('fives').textContent = me.parts.extra ? '+' + me.parts.extra : '0';
  $('news').textContent = newsLine(s, me);
  $('news').className = s.turn === s.me ? 'mine' : '';
  drawCard($('myCard'), me, () => render());
  // Buzz when it becomes my turn. iPhones ignore this.
  const key = s.turn === s.me ? `${s.gameId}/${me.used}` : '';
  if (key && key !== cheered) navigator.vibrate?.(120);
  cheered = key;
}

function drawTheirs() {
  const p = state.players.find(x => x.id === helping);
  $('theirTitle').textContent = p.name;
  $('theirLine').textContent = `${p.score.toLocaleString()} points, ${plural(13 - p.used, 'box').replace('boxs', 'boxes')} left`;
  $('theirUndo').disabled = !p.used;
  drawCard($('theirBoxes'), p, drawTheirs);
}
$('theirUndo').onclick = () => act('undo', { id: helping });

function drawSheet() {
  const s = state, ps = s.players, top = Math.max(...ps.map(p => p.score));
  const row = ([key, name]) => {
    const used = ps.map(p => p.card[key]).filter(x => x != null), best = Math.max(...used);
    return { label: name, cells: ps.map(p => { const x = p.card[key]; return x == null ? { text: '·', mark: 'dim' } : { text: x, mark: !x ? 'bad' : x === best && used.length > 1 ? 'best' : '' }; }) };
  };
  $('sheetTable').style.setProperty('--label', ps.length > 6 ? '74px' : '92px');
  sheetGrid('', ps.map(p => ({ name: nameOf(s, p), me: p.id === s.me, total: p.score, lead: top > 0 && p.score === top })), [
    { label: 'Top half' }, ...Game.UPPER.map(row),
    { label: `Bonus at ${Game.TARGET}`, cells: ps.map(p => p.parts.bonus ? { text: '+' + Game.BONUS, mark: 'best' } : { text: p.parts.upper, sub: ps.length > 6 ? '' : `of ${Game.TARGET}` }) },
    { label: 'Bottom half' }, ...Game.LOWER.map(row),
    ...(s.opts.extras ? [{ label: 'Extra 5 of a kind', cells: ps.map(p => p.parts.extra ? { text: '+' + p.parts.extra, mark: 'best' } : { text: '·', mark: 'dim' }) }] : []),
  ]);
}
$('openSheet').onclick = () => { openPanel('sheet'); drawSheet(); };   // open first, so names can be measured

function drawRules() {
  const s = state, r = ruleWriter();
  r.title('Your turn');
  r.points([['Roll', 'all five dice.'], ['Reroll', 'any of them, up to two more times.'], ['Score', 'use one open box, even if it scores 0. Each box is used once.']]);
  r.title('Top half');
  r.worth('Ones to sixes', 'add up that number');
  r.worth(`${Game.TARGET} or more up top`, '+' + Game.BONUS);
  r.title('Bottom half');
  r.worth('3 of a kind', 'add all five dice'); r.worth('4 of a kind', 'add all five dice');
  r.worth('Full house (3 and 2)', '25'); r.worth('Small straight (4 in a row)', '30'); r.worth('Large straight (5 in a row)', '40');
  r.worth('5 of a kind', '50'); r.worth('Chance', 'add all five dice');
  if (s.opts.extras) {
    r.title('Rolling another 5 of a kind');
    r.para('Once your 5 of a kind box is used:');
    r.points([
      ['Bonus', `if that box scored ${Game.FIVE}, you get +${Game.EXTRA}.`],
      ['Your number first', 'it has to go in its own number up top, if that box is open.'],
      ['Then the bottom half', 'otherwise it can fill any open box there. A full house or straight scores in full.'],
      ['Or a zero', 'if the bottom half is full too, you have to take a 0 up top.'],
    ]);
  }
  $('rulesBody').replaceChildren(...r.out);
}
$('openRules').onclick = () => { drawRules(); openPanel('rules'); };

$('undo').onclick = () => act('undo');
$('openSetup').onclick = () => { $('extras').checked = state.opts.extras; openPanel('setup'); };
$('setupForm').onsubmit = e => { e.preventDefault(); if (act('setup', { extras: $('extras').checked })) $('setup').close(); };

boot();
