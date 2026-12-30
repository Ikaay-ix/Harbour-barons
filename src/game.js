// Pure, JSON-serialisable rules engine. Only the server runs this.
import { BOARD, CARDS } from '../public/data.js';

const TURN_MS = 60000, BID_MS = 15000, TRADE_MS = 45000;
const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const need = (ok, msg) => { if (!ok) throw new Error(msg); };
const log = (s, m) => { s.log.push(m); if (s.log.length > 80) s.log.shift(); };
const P = (s, id) => s.players.find(p => p.id === id);
const alive = s => s.players.filter(p => !p.out);
export const current = s => s.players[s.turn];
const owned = (s, id) => Object.keys(s.owner).map(Number).filter(i => s.owner[i] === id);
const group = i => BOARD.map((b, j) => j).filter(j => BOARD[j].group && BOARD[j].group === BOARD[i].group);
const built = (s, i) => BOARD[i].group && group(i).some(j => s.houses[j]);
const supply = (s, hotel) => (hotel ? 12 : 32) - Object.values(s.houses)
  .reduce((a, n) => a + (hotel ? (n === 5 ? 1 : 0) : (n < 5 ? n : 0)), 0);

export function newGame(players, { minutes = 0 } = {}, now = Date.now(), rng = random) {
  const deck = name => {
    const d = CARDS[name].map((_, i) => i);
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  };
  return {
    players: players.map(p => ({ ...p, cash: 1500, pos: 0, jailed: false, tries: 0, passes: [], out: false })),
    owner: {}, houses: {}, mort: {}, turn: 0, phase: 'roll', dice: [1, 1], rolls: 0, doubles: 0,
    auction: null, queue: [], debts: [], trade: null, card: null, winner: null, log: [],
    decks: { tide: deck('tide'), guild: deck('guild') },
    deadline: now + TURN_MS, endsAt: minutes ? now + minutes * 60000 : null
  };
}

export function netWorth(s, id) {
  return owned(s, id).reduce((a, i) => a + (s.mort[i] ? BOARD[i].price / 2 : BOARD[i].price)
    + (s.houses[i] || 0) * (BOARD[i].house || 0), P(s, id).cash);
}

export function rent(s, i, dice = s.dice[0] + s.dice[1]) {
  const b = BOARD[i], o = s.owner[i];
  if (!o || s.mort[i]) return 0;
  const count = type => owned(s, o).filter(j => BOARD[j].type === type).length;
  if (b.type === 'station') return 25 * 2 ** (count('station') - 1);
  if (b.type === 'utility') return dice * (count('utility') === 2 ? 10 : 4);
  if (s.houses[i]) return b.rent[s.houses[i]];
  return b.rent[0] * (group(i).every(j => s.owner[j] === o) ? 2 : 1);
}

function pay(s, pid, amt, to = null) {
  const p = P(s, pid);
  if (p.cash < amt) return s.debts.push({ pid, amt, to });
  p.cash -= amt;
  if (to) P(s, to).cash += amt;
}

function jail(s, p) {
  p.pos = 10; p.jailed = true; p.tries = 0; s.doubles = 0; s.phase = 'end';
  log(s, `${p.name} is sent to the Brig.`);
}

function moveTo(s, p, pos, salary = true) {
  if (salary && pos <= p.pos) { p.cash += 200; log(s, `${p.name} collects 200.`); }
  p.pos = pos;
}

function land(s, p, mult) {
  const i = p.pos, b = BOARD[i];
  log(s, `${p.name} lands on ${b.name}.`);
  if (b.price) {
    if (!s.owner[i]) s.phase = 'buy';
    else if (s.owner[i] !== p.id && !s.mort[i]) {
      const amt = mult === 'utility' ? 10 * (s.dice[0] + s.dice[1]) : rent(s, i) * (mult === 'station' ? 2 : 1);
      log(s, `${p.name} owes ${amt} rent.`);
      pay(s, p.id, amt, s.owner[i]);
    }
  } else if (b.type === 'tax') pay(s, p.id, b.amount);
  else if (b.type === 'gotojail') jail(s, p);
  else if (b.type === 'tide' || b.type === 'guild') draw(s, p, b.type);
}

function draw(s, p, deck) {
  const n = s.decks[deck].shift(), [text, kind, arg] = CARDS[deck][n];
  if (kind === 'pass') p.passes.push([deck, n]); else s.decks[deck].push(n);
  s.card = { text, id: (s.card?.id || 0) + 1 };
  log(s, `${p.name}: ${text}`);
  if (kind === 'cash') arg > 0 ? p.cash += arg : pay(s, p.id, -arg);
  if (kind === 'each') for (const o of alive(s)) {
    if (o !== p) arg > 0 ? pay(s, o.id, arg, p.id) : pay(s, p.id, -arg, o.id);
  }
  if (kind === 'move') { moveTo(s, p, arg); land(s, p); }
  if (kind === 'back') { p.pos = (p.pos + 40 - arg) % 40; land(s, p); }
  if (kind === 'near') {
    let j = p.pos;
    do j = (j + 1) % 40; while (BOARD[j].type !== arg);
    moveTo(s, p, j); land(s, p, arg);
  }
  if (kind === 'jail') jail(s, p);
  if (kind === 'repair') {
    const cost = owned(s, p.id).reduce((a, i) => a + (s.houses[i] === 5 ? arg[1] : (s.houses[i] || 0) * arg[0]), 0);
    if (cost) pay(s, p.id, cost);
  }
}

function roll(s, p, rng) {
  const d = s.dice = [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
  const dbl = d[0] === d[1], wasJailed = p.jailed;
  s.rolls++;
  log(s, `${p.name} rolls ${d[0]} + ${d[1]}.`);
  if (wasJailed) {
    if (!dbl && ++p.tries < 3) return void (s.phase = 'end');
    if (!dbl) pay(s, p.id, 50);
    p.jailed = false; s.doubles = 0;
  } else {
    s.doubles = dbl ? s.doubles + 1 : 0;
    if (s.doubles === 3) return jail(s, p);
  }
  s.phase = 'end';
  const to = (p.pos + d[0] + d[1]) % 40;
  moveTo(s, p, to); land(s, p);
}

function startAuction(s, space) {
  s.auction = { space, high: 0, bidder: null, passed: [] };
  log(s, `Auction: ${BOARD[space].name}.`);
}

function closeAuction(s) {
  const a = s.auction;
  if (a.bidder) {
    P(s, a.bidder).cash -= a.high; s.owner[a.space] = a.bidder;
    log(s, `${P(s, a.bidder).name} wins ${BOARD[a.space].name} for ${a.high}.`);
  }
  s.auction = null;
}

function finish(s, winner) {
  s.phase = 'over'; s.winner = winner.id; s.auction = s.trade = null; s.debts = []; s.queue = [];
  log(s, `${winner.name} wins the game!`);
}

function endTurn(s) {
  do s.turn = (s.turn + 1) % s.players.length; while (current(s).out);
  s.phase = 'roll'; s.doubles = 0;
}

export function bankrupt(s, pid) {
  const p = P(s, pid), debt = s.debts.find(d => d.pid === pid);
  const heir = debt?.to && !P(s, debt.to).out ? P(s, debt.to) : null;
  p.out = true;
  for (const i of owned(s, pid)) {
    if (s.houses[i]) { p.cash += s.houses[i] * BOARD[i].house / 2; delete s.houses[i]; }
  }
  const props = owned(s, pid);
  if (heir) heir.cash += p.cash;
  for (const i of props) {
    if (heir) {
      s.owner[i] = heir.id;
      if (s.mort[i]) pay(s, heir.id, Math.ceil(BOARD[i].price * 0.05), null);
    } else { delete s.owner[i]; delete s.mort[i]; s.queue.push(i); }
  }
  if (heir) heir.passes.push(...p.passes);
  else for (const [deck, n] of p.passes) s.decks[deck].push(n);
  p.cash = 0; p.passes = [];
  s.debts = s.debts.filter(d => d.pid !== pid);
  s.debts.forEach(d => { if (d.to === pid) d.to = null; });
  if (s.trade && [s.trade.from, s.trade.to].includes(pid)) s.trade = null;
  if (s.auction) {
    if (s.auction.bidder === pid) Object.assign(s.auction, { bidder: null, high: 0, passed: [] });
  }
  log(s, `${p.name} is bankrupt.`);
  if (alive(s).length === 1) return finish(s, alive(s)[0]);
  if (current(s).out) endTurn(s);
}

function manage(s, p, type, i) {
  const b = BOARD[i], n = s.houses[i] || 0;
  need(b && s.owner[i] === p.id, 'Not your property');
  if (type === 'mortgage') {
    need(!s.mort[i] && !built(s, i), 'Sell buildings first, or already mortgaged');
    s.mort[i] = true; p.cash += b.price / 2;
  } else if (type === 'unmortgage') {
    const cost = Math.ceil(b.price * 0.55);
    need(s.mort[i] && p.cash >= cost, 'Cannot unmortgage');
    delete s.mort[i]; p.cash -= cost;
  } else {
    need(b.group, 'Cannot build here');
    const g = group(i), levels = g.map(j => s.houses[j] || 0);
    if (type === 'build') {
      need(g.every(j => s.owner[j] === p.id && !s.mort[j]), 'Need the full unmortgaged set');
      need(n < 5 && n === Math.min(...levels), 'Build evenly');
      need(supply(s, n === 4) > 0, 'No buildings left in supply');
      need(p.cash >= b.house && !s.debts.length, 'Cannot afford or debts pending');
      s.houses[i] = n + 1; p.cash -= b.house;
    } else if (type === 'sell') {
      need(n > 0 && n === Math.max(...levels), 'Sell evenly');
      need(n !== 5 || supply(s, false) >= 4, 'Not enough houses: sell the whole set');
      s.houses[i] = n - 1; p.cash += b.house / 2;
    } else {
      for (const j of g) { p.cash += (s.houses[j] || 0) * b.house / 2; delete s.houses[j]; }
    }
  }
  log(s, `${p.name}: ${type} ${b.name}.`);
}

function checkTrade(s, t) {
  const a = P(s, t.from), b = P(s, t.to);
  need(a && b && a !== b && !a.out && !b.out, 'Invalid trade partner');
  for (const [p, side] of [[a, t.give], [b, t.get]]) {
    need(Number.isInteger(side.cash) && side.cash >= 0 && side.cash <= p.cash, 'Invalid cash');
    need(new Set(side.props).size === side.props.length
      && side.props.every(i => s.owner[i] === p.id && !built(s, i)), 'Invalid property (sell buildings first)');
    need(Number.isInteger(side.passes) && side.passes >= 0 && side.passes <= p.passes.length, 'Invalid pass count');
  }
}

function doTrade(s, t) {
  checkTrade(s, t);
  const a = P(s, t.from), b = P(s, t.to);
  a.cash += t.get.cash - t.give.cash; b.cash += t.give.cash - t.get.cash;
  const fromA = a.passes.splice(0, t.give.passes), fromB = b.passes.splice(0, t.get.passes);
  a.passes.push(...fromB); b.passes.push(...fromA);
  for (const [side, p] of [[t.give, b], [t.get, a]]) for (const i of side.props) {
    s.owner[i] = p.id;
    if (s.mort[i]) pay(s, p.id, Math.ceil(BOARD[i].price * 0.05));
  }
  log(s, `${a.name} and ${b.name} trade.`);
}

// Apply one player action. Throws on anything illegal.
export function act(s, pid, a, now = Date.now(), rng = random) {
  const p = P(s, pid);
  need(s.phase !== 'over' && p && !p.out, 'You cannot act');
  const debtor = s.debts[0];
  const turnAction = () => need(!debtor && !s.auction && current(s) === p, 'Not your turn');
  let reset = true;
  switch (a.type) {
    case 'roll': turnAction(); need(s.phase === 'roll', 'Cannot roll now'); roll(s, p, rng); break;
    case 'fine': case 'usePass':
      turnAction(); need(s.phase === 'roll' && p.jailed, 'Not in the Brig');
      if (a.type === 'fine') { need(p.cash >= 50, 'Not enough cash'); p.cash -= 50; }
      else { need(p.passes.length, 'No pass'); const [deck, n] = p.passes.shift(); s.decks[deck].push(n); }
      p.jailed = false; break;
    case 'buy': {
      turnAction(); const price = BOARD[p.pos].price;
      need(s.phase === 'buy' && p.cash >= price, 'Cannot buy');
      p.cash -= price; s.owner[p.pos] = p.id; s.phase = 'end';
      log(s, `${p.name} buys ${BOARD[p.pos].name}.`); break;
    }
    case 'decline': turnAction(); need(s.phase === 'buy', 'Nothing to decline'); s.phase = 'end'; startAuction(s, p.pos); break;
    case 'bid':
      need(s.auction && Number.isInteger(a.amount) && a.amount > s.auction.high && a.amount <= p.cash, 'Invalid bid');
      need(!s.auction.passed.includes(pid), 'You passed');
      s.auction.high = a.amount; s.auction.bidder = pid; break;
    case 'pass':
      need(s.auction && s.auction.bidder !== pid && !s.auction.passed.includes(pid), 'Cannot pass');
      s.auction.passed.push(pid); reset = false; break;
    case 'end': turnAction(); need(s.phase === 'end', 'Turn not finished'); endTurn(s); break;
    case 'settle':
      need(debtor?.pid === pid && p.cash >= debtor.amt, 'Raise more cash first');
      s.debts.shift(); pay(s, pid, debtor.amt, debtor.to); break;
    case 'bankrupt': need(debtor?.pid === pid, 'You owe nothing'); bankrupt(s, pid); break;
    case 'build': case 'sell': case 'sellSet': case 'mortgage': case 'unmortgage':
      need(!s.auction, 'Wait for the auction'); manage(s, p, a.type, a.space); reset = false; break;
    case 'trade': {
      need(!s.trade && !s.auction, 'A trade or auction is already open');
      const side = x => ({ cash: x?.cash || 0, props: [...(x?.props || [])], passes: x?.passes || 0 });
      const t = { from: pid, to: a.to, give: side(a.give), get: side(a.get), expires: now + TRADE_MS };
      checkTrade(s, t); s.trade = t; reset = false; break;
    }
    case 'accept': need(s.trade?.to === pid && !s.auction, 'No trade for you'); doTrade(s, s.trade); s.trade = null; reset = false; break;
    case 'reject': need(s.trade && [s.trade.to, s.trade.from].includes(pid), 'No trade'); s.trade = null; reset = false; break;
    default: need(false, 'Unknown action');
  }
  advance(s, now, reset);
}

// Resolve automatic transitions after any change.
export function advance(s, now, reset) {
  if (s.phase === 'over') return;
  if (s.auction && alive(s).every(p => p.id === s.auction.bidder || s.auction.passed.includes(p.id))) {
    closeAuction(s); reset = true;
  }
  if (!s.auction && !s.debts.length && s.queue.length) { startAuction(s, s.queue.shift()); reset = true; }
  if (s.phase === 'end' && s.doubles && !current(s).jailed && !s.auction && !s.debts.length) s.phase = 'roll';
  if (reset) s.deadline = now + (s.auction ? BID_MS : TURN_MS);
}

// Raise cash for an absent debtor, or declare bankruptcy.
function liquidate(s, now) {
  const { pid, amt } = s.debts[0], p = P(s, pid);
  for (const i of owned(s, pid)) if (p.cash < amt && s.houses[i]) manage(s, p, 'sellSet', i);
  for (const i of owned(s, pid)) if (p.cash < amt && !s.mort[i] && !built(s, i)) manage(s, p, 'mortgage', i);
  act(s, pid, { type: p.cash >= amt ? 'settle' : 'bankrupt' }, now);
}

// Call from the room's alarm. Returns true if the state changed.
export function tick(s, now = Date.now(), rng = random) {
  if (s.phase === 'over') return false;
  if (s.endsAt && now >= s.endsAt) {
    finish(s, alive(s).sort((a, b) => netWorth(s, b.id) - netWorth(s, a.id))[0]);
    return true;
  }
  let changed = false;
  if (s.trade && now >= s.trade.expires) { s.trade = null; changed = true; }
  if (now < s.deadline) return changed;
  if (s.auction) { closeAuction(s); advance(s, now, true); }
  else if (s.debts.length) liquidate(s, now);
  else act(s, current(s).id, { type: { roll: 'roll', buy: 'decline', end: 'end' }[s.phase] }, now, rng);
  return true;
}

export const nextAlarm = s => s.phase === 'over' ? null
  : Math.min(s.deadline, s.trade?.expires ?? Infinity, s.endsAt ?? Infinity);
