// Compact ?state= for a table query "?Name✨num=c1,c2,...&...".
// The whole table is packed into one BigInt with exact range coding (bigint rANS),
// then written in URL-safe base64. Per player, in order:
//   more   1 if another player follows (the last one's 0 is free)
//   count  cards 0-7
//   cards  how many Jokers, then which other cards, sorted (exact combination coding;
//          v=2 allows repeats for two decks, v=1 links decode as before)
//   order  v=3: deal order, as which of the sorted cards left comes next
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
const C = (n, k) => {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
};
// Cards are a set (v1) or, with two decks, a multiset (v2: dup = 1, a card may repeat).
// Jokers in a hand of n: weight = how many hands have that many, so every hand costs the same.
const jokers = (n, dup) =>
  model(
    Array.from({ length: n + 1 }, (_, j) => C(JOKER + (n - j - 1) * dup, n - j)),
  );
// Next of r cards still to pick, lowest allowed card lo: symbol s is card lo + s.
const pick = (lo, r, dup) =>
  model(
    Array.from({ length: JOKER - lo - (r - 1) * (1 - dup) }, (_, s) =>
      C(JOKER - lo - s - 1 + (r - 1) * dup, r - 1),
    ),
  );

function encodeBig(ops) {
  let x = 0n;
  for (let i = ops.length - 1; i >= 0; i--) {
    const [m, s] = ops[i],
      f = m.w[s];
    x = (x / f) * m.total + m.start[s] + (x % f);
  }
  return x;
}

const decoder = (x) => (m) => {
  const slot = x % m.total;
  let s = 0;
  while (m.start[s + 1] <= slot) s++;
  x = m.w[s] * (x / m.total) + slot - m.start[s];
  return s;
};

const toB64 = (x) => {
  let s = "";
  while (x > 0n) {
    s = B64[Number(x & 63n)] + s;
    x >>= 6n;
  }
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

// "?Name✨num=cards&..." -> "?v=3&state=..."
export function encodeParams(queryStr) {
  const state = encodeState(queryStr);
  return state && `?v=3&state=${state}`;
}

// Card readers: v=3 dealt order, v=2 multiset, v=1 set, no v = oldest format (index into cards left).
const sortedCards = (dup) => (get, count) => {
  const nj = get(jokers(count, dup)),
    cards = [];
  for (let i = 0, lo = 0; i < count - nj; i++) {
    const c = lo + get(pick(lo, count - nj - i, dup));
    cards.push(c);
    lo = c + 1 - dup;
  }
  return cards.concat(Array(nj).fill(JOKER));
};
const ordered = (get, count) => {
  const left = sortedCards(1)(get, count);
  return Array.from({ length: count }, () => left.splice(get(uniform(left.length)), 1)[0]);
};
const READERS = {
  1: sortedCards(0),
  2: sortedCards(1),
  3: ordered,
  "": (get, count) => {
    const left = [...CARDS.keys()],
      cards = [];
    for (let k = 0; k < count; k++) {
      const c = left[get(uniform(left.length))];
      cards.push(c);
      if (c !== JOKER) left.splice(left.indexOf(c), 1);
    }
    return cards;
  },
};

// ?v=&state= params (any version) -> "?Name✨num=cards&..."
export const decodeParams = (params) =>
  decodeState(params.get("state"), READERS[params.get("v") ?? ""]);

function encodeState(queryStr) {
  const clean = queryStr.replace(/^\?/, "");
  if (!clean) return "";
  const ops = [],
    put = (m, s) => ops.push([m, s]);
  let prevNum = 0;
  clean.split("&").forEach((entry, p, all) => {
    const [left, right = ""] = entry.split("=");
    const [name, numStr = "0"] = left.split("✨");
    const cards = right
      .split(",")
      .filter(Boolean)
      .map((c) => {
        const i = cardIdx(c);
        if (i === undefined) throw new Error(`Invalid card for ${name}: ${c}`);
        return i;
      });
    if (cards.length > 7) throw new Error(`Too many cards for ${name}`);
    const num = Number(numStr);
    if (!Number.isSafeInteger(num) || num < 0)
      throw new Error(`Invalid number for ${name}: ${numStr}`);

    if (p > 0) put(BIT, 1);
    put(COUNT, cards.length);
    const rest = cards.filter((c) => c !== JOKER).sort((a, b) => a - b);
    put(jokers(cards.length, 1), cards.length - rest.length);
    rest.forEach((c, i) => {
      const lo = i ? rest[i - 1] : 0;
      put(pick(lo, rest.length - i, 1), c - lo);
    });
    const sorted = rest.concat(Array(cards.length - rest.length).fill(JOKER));
    cards.forEach((c) => {
      const i = sorted.indexOf(c);
      put(uniform(sorted.length), i);
      sorted.splice(i, 1);
    });
    if (num === prevNum + 1) put(NEXT, 0);
    else {
      put(NEXT, 1);
      let n = num;
      do {
        put(HEX, n % 16);
        n = Math.floor(n / 16);
        put(BIT, n > 0 ? 1 : 0);
      } while (n > 0);
    }
    prevNum = num;

    let prev;
    for (const ch of name) {
      if (/^[a-z]$/i.test(ch)) {
        const lower = ch.toLowerCase();
        if ((ch !== lower) !== isWordStart(prev)) put(CHAR, SHIFT);
        put(CHAR, lower.charCodeAt(0) - 96);
      } else if (ch === " ") put(CHAR, SPACE);
      else if (ch === "(") put(CHAR, OPEN);
      else if (ch === ")") put(CHAR, CLOSE);
      else {
        const cp = ch.codePointAt(0);
        put(CHAR, ESC);
        put(BIT, cp < 128 ? 0 : 1);
        put(cp < 128 ? ASCII : UNICODE, cp);
      }
      prev = ch;
    }
    put(CHAR, END);
  });
  return toB64(encodeBig(ops));
}

function decodeState(state, readCards) {
  if (!state) return "";
  if (!readCards) throw new Error("Unknown version");
  const get = decoder(fromB64(state));
  const players = [];
  let prevNum = 0,
    more = true;
  while (more) {
    if (players.length > 1000) throw new Error("Corrupted payload");
    const cards = readCards(get, get(COUNT)).map((c) => CARDS[c]);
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
