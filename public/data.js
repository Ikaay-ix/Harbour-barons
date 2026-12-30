// Board and card data, shared by server and browser.
const P = (name, group, price, house, rent) => ({ type: 'prop', name, group, price, house, rent });
const S = name => ({ type: 'station', name, price: 200 });
const U = name => ({ type: 'utility', name, price: 150 });
const X = (type, name, amount) => ({ type, name, amount });
const tide = () => X('tide', 'Tide Card'), guild = () => X('guild', 'Guild Chest');

export const BOARD = [
  X('start', 'Set Sail'),
  P('Barnacle Row', 'kelp', 60, 50, [2, 10, 30, 90, 160, 250]), guild(),
  P('Mudlark Lane', 'kelp', 60, 50, [4, 20, 60, 180, 320, 450]), X('tax', 'Harbour Dues', 200),
  S('North Ferry'),
  P('Gullwing Street', 'sky', 100, 50, [6, 30, 90, 270, 400, 550]), tide(),
  P('Netmaker Walk', 'sky', 100, 50, [6, 30, 90, 270, 400, 550]),
  P('Saltpan Road', 'sky', 120, 50, [8, 40, 100, 300, 450, 600]),
  X('jail', 'The Brig'),
  P('Coral Parade', 'coral', 140, 100, [10, 50, 150, 450, 625, 750]), U('Lamp Works'),
  P('Shellgrove Avenue', 'coral', 140, 100, [10, 50, 150, 450, 625, 750]),
  P('Pearl Crescent', 'coral', 160, 100, [12, 60, 180, 500, 700, 900]),
  S('East Ferry'),
  P('Lantern Quay', 'amber', 180, 100, [14, 70, 200, 550, 750, 950]), guild(),
  P('Ropewalk', 'amber', 180, 100, [14, 70, 200, 550, 750, 950]),
  P('Cooper’s Yard', 'amber', 200, 100, [16, 80, 220, 600, 800, 1000]),
  X('free', 'Quiet Cove'),
  P('Beacon Hill', 'flag', 220, 150, [18, 90, 250, 700, 875, 1050]), tide(),
  P('Signal Terrace', 'flag', 220, 150, [18, 90, 250, 700, 875, 1050]),
  P('Cannon Bluff', 'flag', 240, 150, [20, 100, 300, 750, 925, 1100]),
  S('South Ferry'),
  P('Sunspit Boulevard', 'sun', 260, 150, [22, 110, 330, 800, 975, 1150]),
  P('Marigold Wharf', 'sun', 260, 150, [22, 110, 330, 800, 975, 1150]), U('Water Tower'),
  P('Goldsand Drive', 'sun', 280, 150, [24, 120, 360, 850, 1025, 1200]),
  X('gotojail', 'Press Gang'),
  P('Fernhollow Gardens', 'pine', 300, 200, [26, 130, 390, 900, 1100, 1275]),
  P('Cedar Heights', 'pine', 300, 200, [26, 130, 390, 900, 1100, 1275]), guild(),
  P('Evergreen Mount', 'pine', 320, 200, [28, 150, 450, 1000, 1200, 1400]),
  S('West Ferry'), tide(),
  P('Admiral’s Esplanade', 'royal', 350, 200, [35, 175, 500, 1100, 1300, 1500]),
  X('tax', 'Luxury Levy', 100),
  P('Sovereign Point', 'royal', 400, 200, [50, 200, 600, 1400, 1700, 2000])
];

export const COLORS = { kelp: '#8a5a3b', sky: '#7ecbe8', coral: '#e86a92', amber: '#f29b38', flag: '#d8433b', sun: '#f4d03f', pine: '#2e8b57', royal: '#2f4bb3' };
export const TOKENS = ['⚓', '🦀', '🐙', '⛵', '🦜', '🐚', '🧭', '🐳'];
export const PLAYER_COLORS = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00'];

// [text, kind, argument]
export const CARDS = {
  tide: [
    ['A fair wind: sail to Set Sail.', 'move', 0], ['Visit Sovereign Point.', 'move', 39],
    ['Report to Cannon Bluff.', 'move', 24], ['Stroll to Coral Parade.', 'move', 11],
    ['Catch the North Ferry.', 'move', 5], ['Go to the nearest ferry; pay double rent.', 'near', 'station'],
    ['Go to the nearest ferry; pay double rent.', 'near', 'station'], ['Go to the nearest works; pay 10× dice.', 'near', 'utility'],
    ['Your catch sells well. Collect 50.', 'cash', 50], ['Brig pass: keep until needed.', 'pass'],
    ['The current drags you back 3 spaces.', 'back', 3], ['Press-ganged! Go to the Brig.', 'jail'],
    ['Storm repairs: 25 per house, 100 per hotel.', 'repair', [25, 100]], ['Fined for speeding in port: 15.', 'cash', -15],
    ['Elected dock captain. Pay each player 50.', 'each', -50], ['Your shipping bond matures. Collect 150.', 'cash', 150]
  ],
  guild: [
    ['Sail to Set Sail.', 'move', 0], ['A bank error in your favour. Collect 200.', 'cash', 200],
    ['Ship’s surgeon fee: 50.', 'cash', -50], ['Sold spare rigging. Collect 50.', 'cash', 50],
    ['Brig pass: keep until needed.', 'pass'], ['Caught smuggling! Go to the Brig.', 'jail'],
    ['Festival savings mature. Collect 100.', 'cash', 100], ['Tax refund. Collect 20.', 'cash', 20],
    ['It is your birthday. Collect 10 from each player.', 'each', 10], ['Insurance pays out 100.', 'cash', 100],
    ['Infirmary bill: 100.', 'cash', -100], ['Navigation school fees: 50.', 'cash', -50],
    ['Consulting fee. Collect 25.', 'cash', 25], ['Quay upkeep: 40 per house, 115 per hotel.', 'repair', [40, 115]],
    ['Second prize at the regatta. Collect 10.', 'cash', 10], ['An aunt leaves you 100.', 'cash', 100]
  ]
};
