// HTML for the player list, odds chips and the odds fan.
import renderCard from "./cards.js";
import { fanOdds, describeCards, topN, mulberry32 } from "./odds.js";

const SUITS = { H: "Hearts", C: "Clubs", S: "Spades", D: "Diamonds" };
const SYM = { H: "♥", D: "♦", C: "♣", S: "♠" };
const RANKS = { A: "Ace", K: "King", Q: "Queen", J: "Jack", T: "10" };
const describeRank = (rank) => RANKS[rank] || rank;

// Analyzer card ("TH", "JK") → display card ("10H", "JOKER").
const toCard = (c) => (c === "JK" ? "JOKER" : c[0] === "T" ? "10" + c[1] : c);

export const fmt = (pct) =>
  pct >= 99.995
    ? "100%"
    : pct >= 10
      ? `${Math.round(pct)}%`
      : pct >= 1
        ? `${pct.toFixed(1)}%`
        : `${+pct.toPrecision(1)}%`;

export function renderAnalysis({
  category,
  rank,
  highCard,
  kickers,
  suit,
  topPair,
  secondPair,
}) {
  switch (category) {
    case "Five of a Kind":
    case "Four of a Kind":
    case "Three of a Kind":
      return `${category} - ${describeRank(rank)}s`;
    case "Full House":
      return "Full House";
    case "Pair":
      return `Pair of ${describeRank(rank)}s`;
    case "Two Pair":
      return `Pairs of ${describeRank(topPair)}s and ${describeRank(secondPair)}s`;
    case "Straight":
      return `${category} - high of ${describeRank(highCard)}`;
    case "High Card":
      return `${describeRank(highCard)}-${(kickers || []).slice(0, 1).map(describeRank)} high`;
    case "Royal Flush":
    case "Flush":
      return `${category} - ${SUITS[suit]}`;
    default:
      console.log("Unhandled possibility", {
        category,
        rank,
        highCard,
        kickers,
        suit,
      });
  }
}

// The `top` likeliest categories as chips, plus the best reachable one starred if it isn't among them.
export function renderChips({ player, odds }, top, sel) {
  const shown = topN(odds.odds, top);
  const tie = shown.length > top;
  const best = odds.odds[0];
  const chip = (o, cls = "", star = "") =>
    `<a class="chip ${cls} ${o.category === sel && !star ? "sel" : ""}" data-player="${player}" data-cat="${o.category}">${star}${o.category}<i>${fmt(o.pct)}</i></a>`;
  return `<div class="chips" data-player="${player}" style="grid-column:1/-1">
        ${shown.map((o) => chip(o)).join("")}
        ${tie ? `<span class="tie">tie at #${top}</span>` : ""}
        ${shown.includes(best) ? "" : chip(best, "best", "★ ")}
    </div>`;
}

// Rosettes pinned to the row's top-left for the expected top 4: all bright, but more tarnished down the order
// (spots, verdigris, frayed tails). [light, dark metal, ribbon, tilt, tails, tarnish]
const spots = (fill, ...c) =>
  c
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`)
    .join("");
const TWINKLE = `<path class="twinkle" d="M16.5 3l.5 1.5 1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5Z" fill="#fff"/>`;
const rosette = (
  [light, dark, ribbon, tilt, tails, tarnish],
  i,
) => `<svg class="medal" viewBox="0 0 20 26" style="rotate:${tilt}deg" aria-label="Expected #${i + 1}">
    <defs><radialGradient id="m${i}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></radialGradient></defs>
    <path d="${tails}" fill="${ribbon}" stroke="#0003" stroke-width=".3"/>
    <circle cx="10" cy="10" r="7.2" fill="${ribbon}" stroke="${ribbon}" stroke-width="1.6" stroke-dasharray="1.2 .6"/>
    <circle cx="10" cy="10" r="6.2" fill="none" stroke="#fff5" stroke-width=".4" stroke-dasharray=".6 .6"/>
    <circle cx="10" cy="10" r="4.4" fill="url(#m${i})" stroke="${dark}" stroke-width=".5"/>${tarnish}
    <text x="10" y="12.2" text-anchor="middle" font-size="6" font-weight="700" font-family="Georgia,serif" fill="#0008">${i + 1}</text>
    <path d="M5 2.6h10" stroke="#e8eef2" stroke-width=".7" stroke-linecap="round"/><circle cx="15" cy="2.6" r="1" fill="none" stroke="#e8eef2" stroke-width=".5"/><circle cx="4.6" cy="2.6" r=".8" fill="#9aa4aa"/>
    ${i ? "" : TWINKLE}</svg>`;
export const MEDALS = [
  [
    "#fff6b0",
    "#d99a00",
    "#1e5bc6",
    -8,
    "M7 15 4.5 25l2-1.5 2 2L9.5 16Z M13 15l2.5 10-2-1.5-2 2L10.5 16Z",
    "",
  ],
  [
    "#ffffff",
    "#8e979d",
    "#d32f2f",
    7,
    "M7 15 4.5 25l2-1.5 2 2L9.5 16Z M13 15l2 8.5-1.7-1-1.8 1.5L10.5 16Z",
    spots("#4a4f5277", [12.5, 8, 0.7], [8, 12.4, 0.5]),
  ],
  [
    "#ffc58a",
    "#9a5520",
    "#f2b705",
    -13,
    "M7 15 5 23.5l1-.7.6 1.1.8-1.2.8.8L9.5 16Z M13 15l1.2 6.5-1-.5-.6 1-.8-1L10.5 16Z",
    spots("#3fae8faa", [7.4, 8.4, 0.9], [12.8, 12, 0.7], [11, 6.6, 0.4]) +
      `<path d="M7 8.5l5.5 3.5" stroke="#0005" stroke-width=".4"/>`,
  ],
  [
    "#e6dcae",
    "#7a6c3c",
    "#43a047",
    17,
    "M7 15 6 21.5l1-.6.5 1.2.9-1.3L9.5 16Z M13 15l.3 3-1.1-.4-.8.7L10.5 16Z",
    spots(
      "#2f9e80bb",
      [7, 9, 1.4],
      [12.6, 12.4, 1.1],
      [12.4, 7.2, 0.7],
      [8.4, 13, 0.5],
    ) +
      spots("#5a3d1a88", [11.2, 9.2, 1]) +
      `<path d="M6.4 11l6.5-4M8 13.4l4.5-2" stroke="#0005" stroke-width=".4"/>`,
  ],
].map(rosette);
// The biggest loser's award: a dull brown rosette with a small polished turd for a centre.
export const TURD = `<svg class="medal turd" viewBox="0 0 20 26" style="rotate:12deg" aria-label="Biggest loser">
    <defs><linearGradient id="turd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a6634"/><stop offset="1" stop-color="#4e2c12"/></linearGradient></defs>
    <path d="M7 15 6 21l1-.6.5 1.2.9-1.3L9.5 16Z M13 15l1 5-1-.5-.6 1-.8-1L10.5 16Z" fill="#7a5a3a"/>
    <circle cx="10" cy="10" r="7.2" fill="#7a5a3a" stroke="#7a5a3a" stroke-width="1.6" stroke-dasharray="1.2 .6"/>
    <circle cx="10" cy="10" r="4.4" fill="#c9b48a"/>
    <path d="M6.6 12.4c0-1 1-1.4 1.8-1.4h3.2c.8 0 1.8.4 1.8 1.4 0 .6-1 1-3.4 1s-3.4-.4-3.4-1Z M7.8 11.1c0-.9 1-1.3 1.8-1.3h1c.8 0 1.6.4 1.6 1.3Z M8.9 9.9c0-.8.6-1.2 1.2-1.4.4-.2.5-.7.3-1.1 1 .4 1.5 1 1.3 1.7-.1.4-.3.8-.6.8Z" fill="url(#turd)"/>
    <path d="M7.6 12.2q1.2-.5 2.6-.4M9 10.6q.8-.4 1.6-.4" stroke="#fff" stroke-opacity=".6" stroke-width=".35" fill="none" stroke-linecap="round"/>
    <path d="M5 2.6h10" stroke="#9aa4aa" stroke-width=".7" stroke-linecap="round"/><circle cx="4.6" cy="2.6" r=".8" fill="#777"/></svg>`;

export function renderPlayer(p, index, { open, top }) {
  const { player, cards, analysis, odds, mark = "" } = p;
  const cls = player === open ? "open" : "";
  const tag = mark
    ? `<span class="tag">${mark === "fav" ? "Favourite" : "Biggest loser"} · ${fmt(p.win)}</span>`
    : p.place
      ? `<span class="tag p${p.place}">${["", "2nd", "3rd", "4th"][p.place]} · ${fmt(p.win)}</span>`
      : "";
  const luck = p.queasy
    ? `<span class="tag luck">🤢 Worst luck · ${fmt(p.before)} → ${fmt(p.win)}</span>`
    : p.lucky
      ? `<span class="tag luck up">⭐ Most improved · ${fmt(p.before)} → ${fmt(p.win)}</span>`
      : "";
  const zaps = mark === "fav" ? `<i class="zap"></i><i class="zap"></i>` : "";
  const badge = p.turd ? TURD : MEDALS[p.medal] || "";
  return `
        <dt class="row ${cls} ${mark} ${p.lucky ? "lucky" : ""}" data-player="${player}">${index + 1}. ${player}${badge}<p>${renderAnalysis(analysis)}</p>${tag}${luck}${zaps}</dt>
        <dd class="row ${cls} ${mark} ${p.queasy ? "queasy" : ""}" data-player="${player}">${cards.map(renderCard).join("")}</dd>
        ${cls ? renderChips(p, top) : ""}
    `;
}

// Fan: every undealt card round a ring; the raised slice is P(category). See odds.js fanOdds.
export function renderFan(p, cat, { deck, seed, top }) {
  const f = fanOdds(p.held, deck, cat, { rng: mulberry32(seed) });
  const { ring: fan, N, W, fl, keys } = f,
    K = keys.length,
    step = 360 / N,
    start = (-W * step) / 2;
  const s = Math.min(N - 1, Math.floor((N + W) / 2)); // seam at 6 o'clock, in the flat part
  // z: flat ring overlaps one way; in the slice, fillers rise towards the outs so outs sit on top.
  const z = (i) =>
    fan[i].cls === "hit"
      ? 3000 + i
      : i < fl
        ? 1000 + i
        : i < W
          ? 2000 - i
          : ((i - s + N) % N) + 1;
  const slot = (i, zz, a = start + (i + 0.5) * step) =>
    `<div class="slot ${fan[i].cls}" data-c="${fan[i].card}" data-a="${a}" style="transform:rotate(${a}deg);z-index:${zz}">${renderCard(toCard(fan[i].card))}</div>`;
  // seam fix: cards just after the seam drawn again on top, clipped to a wedge, so the last tucks under the first
  const seamDeg = start + s * step;
  const pt = (d) =>
    `${400 + 400 * Math.sin((d * Math.PI) / 180)}px ${400 - 400 * Math.cos((d * Math.PI) / 180)}px`;
  const wedge = [
    "400px 400px",
    ...Array.from({ length: 7 }, (_, k) => pt(seamDeg - 50 + (k * 50) / 3)),
  ];
  const seam = `<div style="position:absolute;left:-400px;top:-400px;width:800px;height:800px;z-index:5000;clip-path:polygon(${wedge.join(",")})"><div style="position:absolute;left:400px;top:400px">${Array.from(
    { length: Math.min(32, N) },
    (_, k) => slot((s + k) % N, k + 1),
  ).join("")}</div></div>`;
  const suits = new Set(keys.map((k) => k[1]));
  const sym = suits.size === 1 && !suits.has("K") ? SYM[[...suits][0]] : "out";
  const draws = Array.from({ length: f.draws }, (_, i) =>
    i < f.need
      ? `<div class="draw out">${sym}${i ? "" : `<br>${f.need} of ${K}`}</div>`
      : `<div class="draw">filler</div>`,
  ).join("");
  const pct = fmt(f.pct),
    flat = f.flat.length && f.upgrade;
  const legend = [
    f.made
      ? ["Already made", renderAnalysis(p.analysis)]
      : K
        ? [`${describeCards(keys)} ×${K}`, `→ ${cat}`]
        : null,
    flat
      ? [`${describeCards(f.flat)} ×${f.flat.length}`, `→ ${f.upgrade}`]
      : null,
  ].filter(Boolean);
  const note =
    (f.made
      ? `Already made: nothing to light. Raised slice = ${pct}, all fillers.`
      : `Raised slice = ${pct} of the ring. Lit: the ${K} cards that make it. Behind them, dimmer: fillers, the other cards of a winning draw.`) +
    (flat
      ? ` The ${f.flat.length} cards left flat would upgrade it to ${f.upgrade}.`
      : "");
  return `<div class="fan" data-player="${p.player}">
        <div class="hdr"><b>${p.player} · ${cat}</b><a class="x">✕</a></div>
        <div class="stage"><div class="ring">${fan.map((_, i) => slot(i, z(i))).join("")}${seam}
            <div class="hub"><b>${pct}</b><span>${f.made ? "made" : `${K} key · ${f.fillers} filler`}<br>${f.draws ? `${f.draws} to draw` : "all dealt"}</span></div>
        </div></div>
        <div class="hand">${p.cards.map((c) => `<span class="key">${renderCard(c)}</span>`).join("")}${draws}</div>
        <div class="legend">${legend.map(([a, b]) => `<span>${a} <b>${b}</b></span>`).join("")}</div>
        <p class="note">${note}</p>
        ${renderChips(p, top, cat)}
    </div>`;
}
