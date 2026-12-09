// Compact ?state= for a table query "?Name✨num=c1,c2,...&...".
// The whole table is packed into one BigInt with exact range coding (bigint rANS),
// then written in URL-safe base64. Per player, in order:
//   more   1 if another player follows (the last one's 0 is free)
//   count  cards 0-7
//   cards  index into the cards not yet used in this hand (Joker may repeat)
//   num    "previous + 1" (likely), else hex digits low first, each with a "more" flag
//   name   letters weighted by how often they appear in names; word starts are capitalised
//          by default, a shift flips case, anything else is escaped as a code point
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const RANKS = [
  "A",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
];
const CARDS = [..."shdc"]
  .flatMap((s) => RANKS.map((r) => r + s))
  .concat("Joker");
const JOKER = 52;
const CARD_IDX = new Map(CARDS.map((c, i) => [c.toUpperCase(), i]));
const cardIdx = (c) =>
  CARD_IDX.get(c.toUpperCase().replace(/^T/, "10").replace(/^JK$/, "JOKER"));

// A model is a list of weights; symbol s takes slots [start[s], start[s] + w[s]) of total.
const model = (w) => {
  const start = w.reduce((a, x, i) => (a.push(a[i] + x), a), [0]);
  return {
    w: w.map(BigInt),
    start: start.map(BigInt),
    total: BigInt(start.at(-1)),
    n: w.length,
  };
};
const uniform = (n) => model(Array(n).fill(1));
const BIT = uniform(2),
  HEX = uniform(16),
  COUNT = uniform(8);
const NEXT = model([7, 1]); // num: 0 = previous + 1, 1 = explicit
// Name symbols: 0 end, 1-26 a-z, 27 space, 28 "(", 29 ")", 30 shift, 31 escape
const END = 0,
  SPACE = 27,
  OPEN = 28,
  CLOSE = 29,
  SHIFT = 30,
  ESC = 31;
const CHAR = model([
  140, 110, 15, 25, 30, 100, 8, 15, 35, 75, 15, 20, 60, 30, 80, 55, 10, 2, 65,
  40, 40, 20, 10, 8, 3, 25, 4, 15, 5, 5, 15, 3,
]);
const ASCII = uniform(128),
  UNICODE = uniform(0x110000);

const decoder = (x) => (m) => {
  const slot = x % m.total;
  let s = 0;
  while (m.start[s + 1] <= slot) s++;
  x = m.w[s] * (x / m.total) + slot - m.start[s];
  return s;
};

const fromB64 = (s) =>
  [...s].reduce((x, c) => {
    const v = B64.indexOf(c);
    if (v < 0) throw new Error("Corrupted payload");
    return x * 64n + BigInt(v);
  }, 0n);

const isWordStart = (prev) =>
  prev === undefined || prev === " " || prev === "(";

export function decodeParamsV0(params) {
  const state = params.get("state");
  if (!state) return "";
  const get = decoder(fromB64(state));
  const players = [];
  let prevNum = 0,
    more = true;
  while (more) {
    if (players.length > 1000) throw new Error("Corrupted payload");
    const count = get(COUNT),
      left52 = [...CARDS.keys()],
      cards = [];
    for (let k = 0; k < count; k++) {
      const c = left52[get(uniform(left52.length))];
      cards.push(CARDS[c]);
      if (c !== JOKER) left52.splice(left52.indexOf(c), 1);
    }
    let num = prevNum + 1;
    if (get(NEXT)) {
      num = 0;
      for (let mul = 1, go = 1; go; mul *= 16) {
        num += get(HEX) * mul;
        go = get(BIT);
      }
    }
    prevNum = num;

    let name = "",
      prev,
      shift = false;
    for (let s = get(CHAR); s !== END; s = get(CHAR)) {
      if (name.length > 200) throw new Error("Corrupted payload");
      let ch;
      if (s === SHIFT) {
        shift = true;
        continue;
      }
      if (s <= 26) {
        ch = String.fromCharCode(96 + s);
        if (shift !== isWordStart(prev)) ch = ch.toUpperCase();
      } else if (s === SPACE) ch = " ";
      else if (s === OPEN) ch = "(";
      else if (s === CLOSE) ch = ")";
      else ch = String.fromCodePoint(get(get(BIT) ? UNICODE : ASCII));
      shift = false;
      name += ch;
      prev = ch;
    }
    players.push(`${name}✨${num}=${cards.join(",")}`);
    more = get(BIT) === 1;
  }
  return "?" + players.join("&");
}
