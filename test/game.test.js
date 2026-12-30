import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, act, rent } from '../src/game.js';

const game = () => newGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], {}, 0, () => 0.5);
const dice = (...v) => () => (v.shift() - 1) / 6 + 0.01;

test('rent doubles with a colour set', () => {
  const s = game();
  s.owner[1] = 'a'; assert.equal(rent(s, 1), 2);
  s.owner[3] = 'a'; assert.equal(rent(s, 1), 4);
});
test('building must be even', () => {
  const s = game();
  s.owner[1] = s.owner[3] = 'a';
  act(s, 'a', { type: 'build', space: 1 });
  assert.throws(() => act(s, 'a', { type: 'build', space: 1 }));
  act(s, 'a', { type: 'build', space: 3 });
  assert.equal(s.players[0].cash, 1400);
});
test('third double goes to jail', () => {
  const s = game();
  s.doubles = 2;
  act(s, 'a', { type: 'roll' }, 0, dice(1, 1));
  assert.ok(s.players[0].jailed);
  assert.equal(s.players[0].pos, 10);
});
test('declined property is auctioned', () => {
  const s = game();
  act(s, 'a', { type: 'roll' }, 0, dice(1, 2));
  act(s, 'a', { type: 'decline' });
  act(s, 'b', { type: 'bid', amount: 10 });
  act(s, 'a', { type: 'pass' });
  assert.equal(s.owner[3], 'b');
  assert.equal(s.players[1].cash, 1490);
});
test('bankruptcy leaves a winner', () => {
  const s = game();
  s.debts = [{ pid: 'a', amt: 5000, to: 'b' }];
  act(s, 'a', { type: 'bankrupt' });
  assert.equal(s.winner, 'b');
  assert.equal(s.players[1].cash, 3000);
});
