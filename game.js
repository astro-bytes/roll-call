const VERSION = '10, Dec 25, 2026';   // set when publishing
// Rules and scoring. This runs on the host's phone, which is the only copy of the game that counts.
const Game = (() => {
const MAX_PLAYERS = 8;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const UPPER = [['ones', 'Ones'], ['twos', 'Twos'], ['threes', 'Threes'], ['fours', 'Fours'], ['fives', 'Fives'], ['sixes', 'Sixes']];
const LOWER = [['three', '3 of a kind'], ['four', '4 of a kind'], ['house', 'Full house'], ['small', 'Small straight'], ['large', 'Large straight'], ['five', '5 of a kind'], ['chance', 'Chance']];
const BOXES = [...UPPER, ...LOWER], NAMES = Object.fromEntries(BOXES);
const TARGET = 63, BONUS = 35, FIVE = 50, EXTRA = 100;

class GameError extends Error {}
const need = (ok, msg) => { if (!ok) throw new GameError(msg); };
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

const isUpper = box => UPPER.some(([key]) => key === box);
const sum = list => list.reduce((a, b) => a + b, 0);
const isFive = dice => dice.length === 5 && dice.every(d => d === dice[0]);

// What a roll scores in a box. A wild five of a kind fills the full house and straights at full value.
function worth(box, dice, wild = false) {
  const upper = UPPER.findIndex(([key]) => key === box) + 1;
  if (upper) return sum(dice.filter(d => d === upper));
  const counts = [1, 2, 3, 4, 5, 6].map(n => dice.filter(d => d === n).length), most = Math.max(...counts);
  const run = n => [1, 2, 3, 4, 5, 6].some(start => start + n - 1 <= 6 && counts.slice(start - 1, start - 1 + n).every(Boolean));
  switch (box) {
    case 'three': return most >= 3 ? sum(dice) : 0;
    case 'four': return most >= 4 ? sum(dice) : 0;
    case 'house': return wild || (counts.includes(3) && counts.includes(2)) ? 25 : 0;
    case 'small': return wild || run(4) ? 30 : 0;
    case 'large': return wild || run(5) ? 40 : 0;
    case 'five': return most === 5 ? FIVE : 0;
    default: return sum(dice);
  }
}

// Every box this roll may go in, with its points. After the 5 of a kind box is used, another one is wild:
// it must go in its own number if that's open, then in any open lower box, and only then as a zero up top.
function choices(opts, card, dice) {
  const open = BOXES.map(([key]) => key).filter(key => card[key] == null);
  if (!opts.extras || !isFive(dice) || card.five == null) return Object.fromEntries(open.map(box => [box, worth(box, dice)]));
  const own = UPPER[dice[0] - 1][0], lower = open.filter(box => !isUpper(box));
  if (open.includes(own)) return { [own]: worth(own, dice) };
  return Object.fromEntries((lower.length ? lower : open).map(box => [box, worth(box, dice, true)]));
}
const earnsExtra = (opts, card, dice) => opts.extras && isFive(dice) && card.five === FIVE;

function totals(p) {
  const card = cardOf(p), upper = sum(UPPER.map(([key]) => card[key] || 0)), lower = sum(LOWER.map(([key]) => card[key] || 0));
  const bonus = upper >= TARGET ? BONUS : 0, extra = p.moves.filter(m => m.extra).length * EXTRA;
  return { upper, bonus, lower, extra, total: upper + bonus + lower + extra };
}
const cardOf = p => Object.fromEntries(p.moves.map(m => [m.box, m.points]));
const finished = p => p.moves.length === BOXES.length;

// The next player is the first in seating order who has filled the fewest boxes.
function turn(room) {
  const fewest = Math.min(...room.players.map(p => p.moves.length));
  return room.players.find(p => p.moves.length === fewest);
}

function cleanName(value) {
  const name = String(value || '').replace(/\s+/g, ' ').trim().slice(0, 16);
  need(name, 'Enter your name first.');
  return name;
}

function join(room, rawName, noPhone = false) {
  const name = cleanName(rawName);
  const same = room.players.find(p => p.name.toLowerCase() === name.toLowerCase());
  // Someone whose phone lost its place, or who was playing without one, can get in by typing the same name.
  if (same && !noPhone && (same.noPhone || !same.online) && same.id !== room.host) { same.noPhone = false; same.token = newId(); return same; }
  need(!same || !noPhone, `${same?.name} is already in the game. They can get back in on their own phone.`);
  need(!same, `${same?.name} is already playing. If that's you, close your other tab and try again. If not, pick another name.`);
  need(room.players.length < MAX_PLAYERS, `This game is full. It takes up to ${MAX_PLAYERS} players.`);
  need(room.phase !== 'over', 'This game is over. Join the next one.');
  const player = { id: newId(), token: newId(), name, online: true, noPhone, moves: [] };
  room.players.push(player);
  return player;
}

function create(name) {
  const code = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => LETTERS[n % LETTERS.length]).join('');
  const room = { code, phase: 'lobby', opts: { extras: true }, news: null, players: [], host: null, peerToken: newId(), gameId: newId() };
  room.host = join(room, name).id;
  return room;
}

const hostOnly = (room, me) => need(room.host === me.id, 'Only the host can do that.');

// Players act for themselves. The host also acts for people without a phone, or whose phone has dropped off.
function actingFor(room, me, id) {
  if (!id || id === me.id) return me;
  hostOnly(room, me);
  const p = room.players.find(x => x.id === id && (x.noPhone || !x.online));
  need(p, 'They can do that on their own phone.');
  return p;
}

const actions = {
  setup(room, me, body) {
    hostOnly(room, me);
    need(room.phase === 'lobby', "The rules can't change once the game starts.");
    room.opts = { extras: body.extras === true };
  },
  start(room, me) {
    hostOnly(room, me);
    need(room.phase === 'lobby', 'The game has already started.');
    room.phase = 'play';
  },
  score(room, me, body) {
    const p = actingFor(room, me, body.id);
    need(room.phase === 'play', 'The game is over.');
    need(Array.isArray(body.dice) && body.dice.length === 5 && body.dice.every(d => Number.isInteger(d) && d >= 1 && d <= 6), 'Enter all five dice first.');
    need(Object.hasOwn(NAMES, body.box), 'Pick a box.');
    const card = cardOf(p), open = choices(room.opts, card, body.dice);
    need(card[body.box] == null, 'That box is already used.');
    need(Object.hasOwn(open, body.box), 'That roll has to go in one of the lit boxes.');
    const extra = earnsExtra(room.opts, card, body.dice);
    p.moves.push({ box: body.box, points: open[body.box], extra });
    room.news = { who: p.id, box: body.box, points: open[body.box], extra, five: isFive(body.dice) };
    room.last = p.id;
    if (room.players.every(finished)) room.phase = 'over';
  },
  // Takes back a player's own last box. Once the game is over, the host can reopen the very last one.
  undo(room, me, body) {
    let p;
    if (room.phase === 'over') { hostOnly(room, me); p = room.players.find(x => x.id === room.last) || me; }
    else p = actingFor(room, me, body.id);
    need(room.phase !== 'lobby' && p.moves.length, 'There is nothing to undo.');
    const move = p.moves.pop();
    room.news = { who: p.id, box: move.box, undo: true };
    room.phase = 'play';
  },
  add(room, me, body) { hostOnly(room, me); join(room, body.name, true); },
  move(room, me, body) {
    hostOnly(room, me);
    const from = room.players.findIndex(p => p.id === body.id), to = from + (body.up ? -1 : 1);
    need(from >= 0 && to >= 0 && to < room.players.length, "They can't move any further.");
    [room.players[from], room.players[to]] = [room.players[to], room.players[from]];
  },
  remove(room, me, body) {
    hostOnly(room, me);
    need(body.id !== me.id && room.players.some(p => p.id === body.id), "You can't remove that player.");
    room.players = room.players.filter(p => p.id !== body.id);
    if (room.news?.who === body.id) room.news = null;
    if (room.phase === 'play' && room.players.every(finished)) { room.phase = 'over'; room.last = me.id; }
  },
  again(room, me) {
    hostOnly(room, me);
    need(room.phase === 'over', 'The game is still going.');
    for (const p of room.players) p.moves = [];
    Object.assign(room, { gameId: newId(), phase: 'lobby', news: null, last: null });
  },
};

function view(room, me) {
  const over = room.phase === 'over', top = Math.max(...room.players.map(p => totals(p).total));
  const round = Math.min(BOXES.length, Math.min(...room.players.map(p => p.moves.length)) + 1);
  return {
    gameId: room.gameId, code: room.code, phase: room.phase, opts: room.opts, news: room.news, me: me.id, host: room.host,
    round, turn: room.phase === 'play' ? turn(room).id : null, progress: `round ${round} of ${BOXES.length}`,
    players: room.players.map(p => ({
      id: p.id, name: p.name, online: p.online, noPhone: !!p.noPhone, card: cardOf(p), used: p.moves.length,
      extras: p.moves.filter(m => m.extra).length, parts: totals(p), score: totals(p).total, won: over && totals(p).total === top,
    })),
  };
}

function act(room, me, name, body) {
  need(Object.hasOwn(actions, name), 'Unknown action.');
  actions[name](room, me, body || {});
}

return { create, join, act, view, choices, worth, UPPER, LOWER, NAMES, TARGET, BONUS, EXTRA, FIVE, GameError };
})();
