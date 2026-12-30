import { BOARD, COLORS, TOKENS, PLAYER_COLORS } from './data.js';

const $ = q => document.querySelector(q);
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const code = new URLSearchParams(location.search).get('room');
const store = 'hb-' + code;
let ws, S, retry = 0, skew = 0, zoom = 1, shown = {}, moving = {}, rolls, lastTrade;
const loadKey = () => { try { return localStorage.getItem(store); } catch { return null; } };
let key = loadKey();

const send = m => ws?.readyState === 1 ? ws.send(JSON.stringify(m)) : toast('Not connected');
const act = (type, extra) => send({ type: 'act', action: { type, ...extra } });
let toastTimer;
function toast(m) { $('#toast').textContent = m; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').textContent = '', 4000); }

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?room=${code}`);
  ws.onopen = () => { retry = 0; $('#status').textContent = '🟢 Online'; send({ type: 'hello', key }); };
  ws.onmessage = e => {
    if (e.data === 'pong') return;
    const m = JSON.parse(e.data);
    if (m.type === 'error') toast(m.message);
    if (m.type === 'key') { key = m.key; try { localStorage.setItem(store, key); } catch {} }
    if (m.type === 'state') { S = m; skew = m.now - Date.now(); render(); }
  };
  ws.onclose = () => { $('#status').textContent = '🔴 Reconnecting…'; setTimeout(connect, Math.min(8000, 500 * 2 ** retry++)); };
}

if (code) connect(); else { $('#home').hidden = false; $('#status').textContent = ''; }
$('#create').onclick = async () => {
  try { const r = await (await fetch('/api/create', { method: 'POST' })).json(); location.search = '?room=' + r.code; }
  catch { toast('Could not create a game. Try again.'); }
};
setInterval(() => { if (ws?.readyState === 1) ws.send('ping'); }, 25000);
setInterval(() => {
  const g = S?.game;
  if (!g || g.phase === 'over') return void ($('#timer').textContent = '');
  const left = t => Math.max(0, Math.ceil((t - Date.now() - skew) / 1000));
  const end = g.endsAt ? ` · game ${Math.floor(left(g.endsAt) / 60)}:${String(left(g.endsAt) % 60).padStart(2, '0')}` : '';
  $('#timer').textContent = `⏱ ${left(g.deadline)}s${end}`;
}, 500);

$('#copy').onclick = () => navigator.clipboard.writeText(location.href).then(() => toast('Link copied'), () => prompt('Copy this link', location.href));
$('#joinBtn').onclick = () => send({ type: 'join', name: $('#name').value, token: $('#token').value, color: $('#color').value });
$('#start').onclick = () => send({ type: 'start', minutes: +$('#minutes').value });
$('#chatform').onsubmit = e => { e.preventDefault(); send({ type: 'chat', text: $('#msg').value }); $('#msg').value = ''; };
$('#close').onclick = () => $('#side').classList.remove('open');
document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => {
  $('#side').classList.add('open');
  document.querySelectorAll('[data-tab]').forEach(d => d.classList.toggle('show', d.dataset.tab === b.dataset.open));
});

// Board
const grid = i => i <= 10 ? [11, 11 - i] : i <= 20 ? [21 - i, 1] : i <= 30 ? [1, i - 19] : [i - 29, 11];
const icons = { station: '⛴', utility: '⚙️', tide: '🌊', guild: '📦', tax: '💰', start: '➡️', jail: '⛓', free: '🏝', gotojail: '👮' };
const cells = BOARD.map((b, i) => {
  const el = document.createElement('button');
  el.className = 'cell';
  [el.style.gridRow, el.style.gridColumn] = grid(i);
  el.onclick = () => details(i);
  $('#board').append(el);
  return el;
});

// Pinch to zoom the board
let pinch;
const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
$('#zoom').addEventListener('touchstart', e => { if (e.touches.length === 2) pinch = { d: dist(e.touches), z: zoom }; }, { passive: true });
$('#zoom').addEventListener('touchmove', e => {
  if (e.touches.length !== 2 || !pinch) return;
  e.preventDefault();
  zoom = Math.min(3, Math.max(1, pinch.z * dist(e.touches) / pinch.d));
  $('#board').style.width = zoom * 100 + '%';
}, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());

const player = id => S.game?.players.find(p => p.id === id) || S.seats.find(p => p.id === id);
const me = () => S.game?.players.find(p => p.id === S.you);

function button(parent, label, fn, off) {
  const b = document.createElement('button');
  b.textContent = label; b.onclick = fn; b.disabled = !!off; parent.append(b);
  return b;
}

function render() {
  const g = S.game, seated = S.seats.some(s => s.id === S.you);
  $('#lobby').hidden = !!g; $('#game').hidden = !g;
  if (!g) {
    $('#join').hidden = seated; $('#hostbox').hidden = S.you !== S.host; $('#start').disabled = S.seats.length < 2;
    for (const [id, list, prop] of [['#token', TOKENS, 'token'], ['#color', PLAYER_COLORS, 'color']]) {
      const el = $(id), old = el.value, free = list.filter(v => !S.seats.some(s => s[prop] === v));
      const names = ['Red', 'Blue', 'Green', 'Yellow', 'Purple', 'Orange'];
      el.innerHTML = free.map(v => `<option value="${v}">${prop === 'color' ? names[list.indexOf(v)] : v}</option>`).join('');
      if (free.includes(old)) el.value = old;
    }
    seatList($('#seats'));
    return;
  }
  cells.forEach((el, i) => {
    const b = BOARD[i], o = g.owner[i] && player(g.owner[i]), n = g.houses[i] || 0;
    el.innerHTML = (b.group ? `<u style="background:${COLORS[b.group]}">${n === 5 ? '🏨' : '▮'.repeat(n)}</u>` : `<span>${icons[b.type]}</span>`)
      + `<span>${esc(b.name)}</span>` + (g.mort[i] ? '<b>M</b>' : '') + (o ? `<s style="background:${o.color}"></s>` : '');
  });
  pieces(g);
  const dice = $('#dice');
  [...dice.children].forEach((d, i) => d.textContent = g.dice[i]);
  if (rolls !== g.rolls) { dice.classList.remove('spin'); void dice.offsetWidth; dice.classList.add('spin'); rolls = g.rolls; }
  $('#cardtext').textContent = g.card?.text || '';
  panels(g); actions(g);
}

function seatList(parent) {
  parent.innerHTML = '';
  for (const s of S.seats) {
    const p = player(s.id), li = document.createElement(parent.tagName === 'UL' ? 'li' : 'div');
    li.className = 'row';
    li.innerHTML = `<span class="dot" style="background:${s.color}">${s.token}</span><b>${esc(s.name)}</b>`
      + `<span>${s.id === S.host ? '★host ' : ''}${s.online ? '' : '(away) '}${p?.cash != null ? (p.out ? 'bankrupt' : '$' + p.cash + (p.jailed ? ' ⛓' : '')) : ''}</span>`;
    if (S.you === S.host && s.id !== S.you) button(li, 'Remove', () => confirm(`Remove ${s.name}?`) && send({ type: 'kick', id: s.id }));
    parent.append(li);
  }
}

function pieces(g) {
  for (const p of g.players) {
    let el = document.getElementById('p' + p.id);
    if (p.out) { el?.remove(); continue; }
    if (!el) { el = document.createElement('div'); el.id = 'p' + p.id; el.className = 'piece'; el.textContent = p.token; el.style.background = p.color; $('#pieces').append(el); shown[p.id] = p.pos; }
    const place = () => {
      const [r, c] = grid(shown[p.id]), k = g.players.indexOf(p);
      el.style.left = `${(c - 1 + (k % 3) * .3) * 100 / 11}%`;
      el.style.top = `${(r - 1 + .25 + Math.floor(k / 3) * .35) * 100 / 11}%`;
    };
    clearInterval(moving[p.id]); place();
    moving[p.id] = setInterval(() => {
      if (shown[p.id] === p.pos) return clearInterval(moving[p.id]);
      shown[p.id] = p.jailed ? p.pos : (shown[p.id] + 1) % 40; place();
    }, 130);
  }
}

function panels(g) {
  seatList($('[data-tab=players]'));
  if (me() && !me().out && g.phase !== 'over') button($('[data-tab=players]'), 'Propose trade', tradeDialog, g.trade || g.auction);
  const props = $('[data-tab=props]');
  props.innerHTML = '<h3>Your property</h3>';
  Object.keys(g.owner).filter(i => g.owner[i] === S.you).forEach(i => {
    const b = button(props, `${BOARD[i].name}${g.mort[i] ? ' (mortgaged)' : ''}`, () => details(+i));
    b.style.cssText = `display:block;width:100%;margin:4px 0;border-left:12px solid ${COLORS[BOARD[i].group] || '#456'}`;
  });
  $('[data-tab=log]').innerHTML = '<h3>Log</h3>' + g.log.slice().reverse().map(l => `<div>${esc(l)}</div>`).join('');
  $('#msgs').innerHTML = S.chat.map(c => `<div><b>${esc(c.name)}:</b> ${esc(c.text)}</div>`).join('');
  $('#msgs').scrollTop = 1e6;
}

function actions(g) {
  const bar = $('#actions'), p = me(), debt = g.debts[0], turn = g.players[g.turn], a = g.auction, t = g.trade;
  bar.innerHTML = '';
  let text = `${turn.name}’s turn`;
  if (g.phase === 'over') {
    text = `🏆 ${player(g.winner).name} wins!`;
    button(bar, 'New game', () => location.href = '/');
  } else if (a) {
    text = `Auction: ${BOARD[a.space].name}. ${a.bidder ? `$${a.high} by ${player(a.bidder).name}` : 'No bids'}`;
    if (p && !p.out && !a.passed.includes(p.id)) {
      for (const up of [1, 10, 50]) button(bar, `Bid $${a.high + up}`, () => act('bid', { amount: a.high + up }), a.high + up > p.cash);
      button(bar, 'Pass', () => act('pass'), a.bidder === p.id);
    }
  } else if (debt) {
    text = `${player(debt.pid).name} must pay $${debt.amt}`;
    if (p?.id === debt.pid) {
      text += '. Sell or mortgage in Property, then pay.';
      button(bar, 'Pay', () => act('settle'), p.cash < debt.amt);
      button(bar, 'Go bankrupt', () => confirm('Give up and go bankrupt?') && act('bankrupt'));
    }
  } else if (turn.id === S.you) {
    text = 'Your turn';
    if (g.phase === 'roll') {
      button(bar, '🎲 Roll', () => act('roll'));
      if (p.jailed) { button(bar, 'Pay $50', () => act('fine'), p.cash < 50); button(bar, 'Use pass', () => act('usePass'), !p.passes.length); }
    }
    if (g.phase === 'buy') {
      const b = BOARD[p.pos];
      button(bar, `Buy ${b.name} $${b.price}`, () => act('buy'), p.cash < b.price);
      button(bar, 'Auction', () => act('decline'));
      button(bar, 'Details', () => details(p.pos));
    }
    if (g.phase === 'end') button(bar, 'End turn', () => act('end'));
  }
  if (t && t.to === S.you) {
    const list = s => [`$${s.cash}`, ...s.props.map(i => BOARD[i].name), s.passes ? `${s.passes} pass` : ''].filter(Boolean).join(', ');
    text += ` · ${player(t.from).name} offers ${list(t.give)} for your ${list(t.get)}`;
  }
  if (t && (t.to === S.you || t.from === S.you)) {
    if (t.to === S.you) button(bar, 'Accept trade', () => act('accept'));
    button(bar, t.to === S.you ? 'Reject trade' : 'Cancel trade', () => act('reject'));
  }
  $('#prompt').textContent = text;
}

function modal(html) {
  const d = $('#dlg');
  d.innerHTML = html + '<div class="row"></div>';
  button(d.lastChild, 'Close', () => d.close());
  if (!d.open) d.showModal();
  return d.lastChild;
}

function details(i) {
  const b = BOARD[i], g = S.game, mine = g.owner[i] === S.you && g.phase !== 'over';
  let info = b.amount ? `Pay $${b.amount}` : '';
  if (b.price) info = `Price $${b.price} · mortgage $${b.price / 2}<br>Owner: ${g.owner[i] ? esc(player(g.owner[i]).name) : 'none'}`;
  if (b.rent) info += `<br>Rent $${b.rent[0]} (double with full set)<br>1–4 houses: $${b.rent.slice(1, 5).join(', $')}<br>Hotel: $${b.rent[5]}<br>Building cost $${b.house}`;
  if (b.type === 'station') info += '<br>Rent $25 / 50 / 100 / 200 by ferries owned';
  if (b.type === 'utility') info += '<br>Rent 4× dice, or 10× with both works';
  const row = modal(`<h3>${esc(b.name)}</h3><p>${info}</p>`);
  if (!mine) return;
  const go = type => () => { act(type, { space: i }); $('#dlg').close(); };
  if (b.group) { button(row, 'Build', go('build')); button(row, 'Sell 1', go('sell')); button(row, 'Sell set', go('sellSet')); }
  button(row, g.mort[i] ? 'Unmortgage' : 'Mortgage', go(g.mort[i] ? 'unmortgage' : 'mortgage'));
}

function tradeDialog() {
  const g = S.game, others = g.players.filter(p => !p.out && p.id !== S.you);
  const side = (id, pre, title) => `<h4>${title}</h4><label>Cash <input type="number" min="0" value="0" id="${pre}cash"></label><label>Brig passes (has ${player(id).passes.length}) <input type="number" min="0" value="0" id="${pre}pass"></label>`
    + Object.keys(g.owner).filter(i => g.owner[i] === id).map(i => `<label><input type="checkbox" name="${pre}" value="${i}">${esc(BOARD[i].name)}</label>`).join('');
  const draw = to => {
    const row = modal(`<h3>Trade with</h3><select id="partner">${others.map(p => `<option value="${p.id}" ${p.id === to ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>${side(S.you, 'g', 'You give')}${side(to, 'r', 'You get')}`);
    $('#partner').onchange = e => draw(e.target.value);
    const read = pre => ({ cash: +$(`#${pre}cash`).value, passes: +$(`#${pre}pass`).value, props: [...document.querySelectorAll(`[name=${pre}]:checked`)].map(c => +c.value) });
    button(row, 'Offer', () => { act('trade', { to, give: read('g'), get: read('r') }); $('#dlg').close(); });
  };
  draw(others[0].id);
}
