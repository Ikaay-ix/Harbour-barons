import { DurableObject } from 'cloudflare:workers';
import { newGame, act, tick, nextAlarm, bankrupt, advance } from './game.js';
import { TOKENS, PLAYER_COLORS } from '../public/data.js';

const IDLE = 86400000, GRACE = 20000;
const need = (ok, m) => { if (!ok) throw new Error(m); };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const room = code => env.ROOMS.get(env.ROOMS.idFromName(code));
    if (url.pathname === '/api/create' && req.method === 'POST') {
      const code = crypto.randomUUID().replaceAll('-', '').slice(0, 10);
      await room(code).create(code);
      return Response.json({ code });
    }
    const code = url.searchParams.get('room') || '';
    if (url.pathname === '/ws' && /^[a-f0-9]{10}$/.test(code)) {
      if (req.headers.get('Origin') !== url.origin) return new Response('Forbidden', { status: 403 });
      return room(code).fetch(req);
    }
    return env.ASSETS.fetch(req);
  }
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.r = await ctx.storage.get('room'); });
  }

  async create(code) {
    this.r = { code, host: null, seats: [], game: null, chat: [], touched: Date.now(), hostGone: null };
    await this.save();
  }

  fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  online(skip) {
    return new Set(this.ctx.getWebSockets().filter(w => w !== skip && w.readyState === 1)
      .map(w => w.deserializeAttachment()?.id).filter(Boolean));
  }

  async save(skip) {
    const r = this.r;
    await this.ctx.storage.put('room', r);
    const times = [r.touched + IDLE, r.hostGone, r.game && nextAlarm(r.game)].filter(Boolean);
    await this.ctx.storage.setAlarm(Math.max(Date.now() + 500, Math.min(...times)));
    const on = this.online(skip);
    const game = r.game && { ...r.game, decks: undefined, queue: undefined };
    const seats = r.seats.map(({ key, ...s }) => ({ ...s, online: on.has(s.id) }));
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === skip) continue;
      const you = ws.deserializeAttachment()?.id || null;
      try { ws.send(JSON.stringify({ type: 'state', you, host: r.host, seats, game, chat: r.chat, now: Date.now() })); } catch {}
    }
  }

  async webSocketMessage(ws, raw) {
    try {
      need(this.r, 'Room not found. Create a new game.');
      need(typeof raw === 'string' && raw.length < 4000, 'Bad message');
      const m = JSON.parse(raw), r = this.r, now = Date.now();
      let id = ws.deserializeAttachment()?.id;
      if (m.type === 'hello') {
        const seat = r.seats.find(s => s.key === m.key);
        if (seat) { ws.serializeAttachment({ id: seat.id }); if (r.host === seat.id) r.hostGone = null; }
      } else if (m.type === 'join') {
        need(!id && !r.game && r.seats.length < 6, 'Cannot join: game started or full');
        const name = String(m.name || '').trim().slice(0, 16);
        need(name && TOKENS.includes(m.token) && PLAYER_COLORS.includes(m.color), 'Fill in every field');
        need(!r.seats.some(s => s.token === m.token || s.color === m.color || s.name === name), 'Name, token or colour taken');
        const seat = { id: crypto.randomUUID().slice(0, 8), key: crypto.randomUUID(), name, token: m.token, color: m.color };
        r.seats.push(seat); r.host ||= seat.id;
        ws.serializeAttachment({ id: seat.id });
        ws.send(JSON.stringify({ type: 'key', key: seat.key }));
      } else {
        need(r.seats.some(s => s.id === id), 'You are not seated');
        if (m.type === 'start') {
          need(id === r.host && !r.game && r.seats.length >= 2, 'Host needs at least 2 players');
          const minutes = [0, 30, 60, 90, 120].includes(m.minutes) ? m.minutes : 0;
          r.game = newGame(r.seats.map(({ key, ...s }) => s), { minutes }, now);
        } else if (m.type === 'kick') {
          need(id === r.host && m.id !== id, 'Host only');
          const g = r.game;
          if (g && g.phase !== 'over' && g.players.some(p => p.id === m.id && !p.out)) {
            g.debts = g.debts.filter(d => d.pid !== m.id);
            bankrupt(g, m.id); advance(g, now, true);
          }
          r.seats = r.seats.filter(s => s.id !== m.id);
          for (const w of this.ctx.getWebSockets())
            if (w.deserializeAttachment()?.id === m.id) { w.serializeAttachment(null); w.close(4001, 'Removed'); }
        } else if (m.type === 'chat') {
          const text = String(m.text || '').trim().slice(0, 200);
          if (text) r.chat = [...r.chat, { id, name: r.seats.find(s => s.id === id).name, text }].slice(-50);
        } else if (m.type === 'act') {
          need(r.game, 'Game not started');
          const g = structuredClone(r.game);
          act(g, id, m.action, now);
          r.game = g;
        }
      }
      r.touched = now;
      await this.save();
    } catch (e) {
      ws.send(JSON.stringify({ type: 'error', message: e.message }));
    }
  }

  async webSocketClose(ws) { await this.gone(ws); }
  async webSocketError(ws) { await this.gone(ws); }
  async gone(ws) {
    if (!this.r) return;
    if (!this.online(ws).has(this.r.host)) this.r.hostGone ||= Date.now() + GRACE;
    await this.save(ws);
  }

  async alarm() {
    const r = this.r, now = Date.now();
    if (!r) return;
    const on = this.online();
    if (now >= r.touched + IDLE) {
      if (!on.size) { this.r = null; return this.ctx.storage.deleteAll(); }
      r.touched = now;
    }
    if (r.hostGone && now >= r.hostGone) {
      if (!on.has(r.host)) r.host = r.seats.find(s => on.has(s.id))?.id || r.host;
      r.hostGone = null;
    }
    if (r.game) tick(r.game, now);
    await this.save();
  }
}
