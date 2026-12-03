// Hand odds: what each player's 7-card hand will end up as, from the cards still undealt.
import { evaluateHand } from "./card_analyzer.js";

export const ORDER = ["High Card","Pair","Two Pair","Three of a Kind","Straight","Flush",
  "Full House","Four of a Kind","Straight Flush","Royal Flush","Five of a Kind"];
export const CONFIG_KEYS = new Set(["decks", "jokers", "top", "open", "fan", "seed"]);
export const HAND = 7;
const EXACT_LIMIT = 200000, SAMPLES = 20000;

// URL card ("10H", "JOKER", "As") → analyzer card ("TH", "JK", "AS").
export function toAnalysis(card) {
  card = card.trim().toUpperCase();
  if (card === "JOKER" || card === "JK") return "JK";
  return card.startsWith("10") ? "T" + card.at(-1) : card;
}

export function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Full shoe for `decks` decks with `jokers` jokers per deck.
export function fullDeck(decks = 2, jokers = 2) {
  const one = [..."23456789TJQKA"].flatMap(r => [..."CDHS"].map(s => r + s));
  return Array.from({ length: decks }, () => [...one, ...Array(jokers).fill("JK")]).flat();
}

// Shoe minus the face-up cards (one copy removed per card shown).
export function remaining(deck, faceUp) {
  const left = [...deck];
  for (const c of faceUp) { const i = left.indexOf(c); if (i >= 0) left.splice(i, 1); }
  return left;
}

// Players, settings and the undealt deck from a query string.
export function readTable(search) {
  const params = new URLSearchParams(search);
  const num = (k, d) => params.has(k) ? +params.get(k) : d;
  const players = [...params].filter(([k]) => !CONFIG_KEYS.has(k))
    .map(([player, cards]) => ({ player, cards: cards.split(",").map(c => c.trim()).filter(Boolean) }));
  const faceUp = players.flatMap(p => p.cards.map(toAnalysis));
  return {
    players, top: num("top", 3), seed: num("seed", 2026),
    deck: remaining(fullDeck(num("decks", 2), num("jokers", 2)), faceUp),
  };
}

const choose = (n, k) => { let r = 1; for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1); return Math.round(r); };

// Odds of each final category for a player holding `held`, drawing up to 7 from `deck`.
// Exact (weighted over distinct cards) when C(deck, draws) ≤ 200k, else 20k seeded random deals.
// `onDeal(drawn, category, weight)` sees every deal counted.
export function handOdds(held, deck, { rng = mulberry32(2026), draws = Math.max(0, HAND - held.length), onDeal } = {}) {
  const counts = {};
  let total = 0;
  const add = (cards, w) => {
    const c = evaluateHand(cards).category;
    counts[c] = (counts[c] || 0) + w; total += w;
    onDeal?.(cards.slice(held.length), c, w);
  };
  const exact = choose(deck.length, draws) <= EXACT_LIMIT;
  if (exact) {
    const mult = {};
    for (const c of deck) mult[c] = (mult[c] || 0) + 1;
    const types = Object.keys(mult);
    const rec = (i, hand, left, w) => {
      if (!left) return add(hand, w);
      if (i === types.length) return;
      const t = types[i], m = mult[t];
      for (let k = Math.min(m, left); k >= 0; k--)
        rec(i + 1, k ? [...hand, ...Array(k).fill(t)] : hand, left - k, w * choose(m, k));
    };
    rec(0, held, draws, 1);
  } else {
    const pool = [...deck];
    for (let n = 0; n < SAMPLES; n++) {
      for (let i = 0; i < draws; i++) { const j = i + Math.floor(rng() * (pool.length - i)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      add([...held, ...pool.slice(0, draws)], 1);
    }
  }
  const odds = ORDER.filter(c => counts[c]).reverse().map(c => ({ category: c, count: counts[c], pct: 100 * counts[c] / total }));
  return { exact, draws, total, odds, best: odds[0]?.category };
}

// Comparable hand strength: category, then the analyzer's ranks in order of importance.
const RV = r => "23456789TJQKA".indexOf(r);
export function strength(cards) {
  const a = evaluateHand(cards);
  return [ORDER.indexOf(a.category), ...[a.rank, a.highRank, a.trip, a.pair, a.topPair, a.secondPair, a.highCard, a.kicker,
    ...(a.kickers || [])].filter(r => r != null).map(RV)];
}
export const beats = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? -1) !== (b[i] ?? -1)) return (a[i] ?? -1) - (b[i] ?? -1); return 0; };

// Each player's chance (%) of the best hand once all are dealt out to 7; ties split.
export function winOdds(hands, deck, { rng = mulberry32(2026), samples = 2000 } = {}) {
  const wins = hands.map(() => 0), pool = [...deck];
  const need = hands.map(h => Math.max(0, HAND - h.length)), total = need.reduce((a, b) => a + b, 0);
  if (total > pool.length) return wins;
  const n = total ? samples : 1;
  for (let s = 0; s < n; s++) {
    for (let i = 0; i < total; i++) { const j = i + Math.floor(rng() * (pool.length - i)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    let at = 0, best = null, top = [];
    hands.forEach((h, k) => {
      const st = strength([...h, ...pool.slice(at, at += need[k])]), d = best ? beats(st, best) : 1;
      if (d > 0) { best = st; top = [k]; } else if (d === 0) top.push(k);
    });
    for (const k of top) wins[k] += 1 / top.length;
  }
  return wins.map(w => 100 * w / n);
}

// The fan for one category: every undealt card round a ring, the raised slice sized to P(cat).
// Each card is judged by P(cat | it's drawn): an out lifts the odds (lit, in front),
// a flat card never makes cat (it upgrades past it), the rest are fillers padding the slice.
export function fanOdds(held, deck, cat, opts = {}) {
  const per = {}, wins = [];
  const res = handOdds(held, deck, { ...opts, onDeal(drawn, c, w) {
    for (const t of new Set(drawn)) {
      const s = per[t] ??= { n: 0, hit: 0, cats: {} };
      s.n += w; s.cats[c] = (s.cats[c] || 0) + w;
      if (c === cat) s.hit += w;
    }
    if (c === cat) wins.push(drawn);
  } });
  const P = (res.odds.find(o => o.category === cat)?.pct ?? 0) / 100;
  const made = evaluateHand(held).category === cat;
  const p = t => per[t]?.n ? per[t].hit / per[t].n : 0;
  const byP = (a, b) => p(b) - p(a);
  const flat = deck.filter(t => !per[t]?.hit), live = deck.filter(t => per[t]?.hit);
  const outs = made ? [] : live.filter(t => p(t) >= P * 1.1).sort(byP);
  const others = live.filter(t => !outs.includes(t)).sort(byP);
  const N = deck.length, W = Math.round(P * N);
  const keys = outs.slice(0, W), pad = [...others, ...outs.slice(W), ...flat];
  const F = Math.max(0, W - keys.length), fl = Math.floor(F / 2);
  const ring = [
    ...pad.slice(0, fl).map(card => ({ card, cls: "fill" })),
    ...keys.map(card => ({ card, cls: "hit" })),
    ...pad.slice(fl, F).map(card => ({ card, cls: "fill" })),
    ...pad.slice(F).map(card => ({ card, cls: "" })),
  ];
  const outSet = new Set(keys);
  const need = keys.length ? Math.min(...wins.map(d => d.filter(t => outSet.has(t)).length)) : 0;
  const up = {};
  for (const t of new Set(flat)) for (const [c, w] of Object.entries(per[t]?.cats || {})) up[c] = (up[c] || 0) + w;
  const upgrade = Object.keys(up).filter(c => ORDER.indexOf(c) > ORDER.indexOf(cat)).sort((a, b) => up[b] - up[a])[0];
  return { cat, pct: 100 * P, draws: res.draws, made, N, W, fl, ring, keys, fillers: F, need, flat, upgrade };
}

// Short name for a group of cards: "Hearts", "7s + Jokers", "A♥ 6♥ Jokers".
const SUIT = { H: ["♥", "Hearts"], D: ["♦", "Diamonds"], C: ["♣", "Clubs"], S: ["♠", "Spades"] };
export function describeCards(cards) {
  const types = [...new Set(cards)], jokers = types.includes("JK");
  const real = types.filter(t => t !== "JK");
  const rank = r => r === "T" ? "10" : r;
  if (!real.length) return jokers ? "Jokers" : "";
  let text;
  if (real.every(t => t[1] === real[0][1])) text = real.length > 4 ? SUIT[real[0][1]][1] : real.map(t => rank(t[0]) + SUIT[t[1]][0]).join(" ");
  else if (real.every(t => t[0] === real[0][0])) text = rank(real[0][0]) + "s";
  else text = real.length > 4 ? "Outs" : real.map(t => rank(t[0]) + SUIT[t[1]][0]).join(" ");
  return jokers ? `${text} + Jokers` : text;
}

// The `n` likeliest categories; a tie at the cutoff keeps every tied one.
export function topN(odds, n = 3) {
  const sorted = [...odds].sort((a, b) => b.count - a.count || ORDER.indexOf(b.category) - ORDER.indexOf(a.category));
  const cut = sorted[n - 1]?.count;
  return cut === undefined ? sorted : sorted.filter(o => o.count >= cut);
}
