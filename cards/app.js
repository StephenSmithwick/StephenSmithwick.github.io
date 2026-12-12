import evaluateHand from "./card_analyzer.js";
import {
  readTable,
  handOdds,
  winOdds,
  toAnalysis,
  mulberry32,
  strength,
  beats,
  HAND,
} from "./odds.js";
import { renderPlayer, renderFan } from "./view.js";
import {
  slide,
  dealIn,
  fanSwap,
  flyOuts,
  dealOut,
  ringState,
  flies,
  rain,
  arcs,
  stars,
} from "./motion.js";

export function renderApp() {
  // UI state lives in params (seeded from the URL on load); clicks change it in memory, never the URL.
  const params = new URLSearchParams(location.search);
  const { players: table, deck, top, seed } = readTable(location.search);
  const players = table
    .map(({ player, cards }) => {
      cards = cards.map((c) => c.toUpperCase());
      const held = cards.map(toAnalysis);
      return {
        player,
        cards,
        held,
        now: strength(held),
        analysis: evaluateHand(held),
        odds: handOdds(held, deck, { rng: mulberry32(seed) }),
      };
    })
    .toSorted((a, b) => beats(b.now, a.now)); // by the hand held now, not its potential
  // Favourite (best chance to win) and biggest loser (worst), when there's a contest.
  winOdds(
    players.map((p) => p.held),
    deck,
    { rng: mulberry32(seed) },
  ).forEach((w, i) => (players[i].win = w));
  if (players.length > 1) {
    const by = players.toSorted((a, b) => b.win - a.win);
    by[0].mark = "fav";
    if (by.at(-1).win < by[0].win) by.at(-1).mark = "loser";
    // Rosettes for the top 4 once every card is dealt; until then, pills for expected 2nd–4th.
    const dealt = players.every((p) => p.cards.length >= HAND);
    by.filter((p) => p.mark !== "loser")
      .slice(0, 4)
      .forEach((p, i) => (dealt ? (p.medal = i) : i && (p.place = i)));
    if (dealt && by.at(-1).mark === "loser") by.at(-1).turd = true;
    // Win odds before each hand's last 2 cards vs now: the biggest drop (25+ points) turns queasy, the biggest lift gets stars.
    if (players.every((p) => p.held.length > 2)) {
      const last = players.flatMap((p) => p.held.slice(-2));
      winOdds(
        players.map((p) => p.held.slice(0, -2)),
        [...deck, ...last],
        { rng: mulberry32(seed) },
      ).forEach((w, i) => (players[i].before = w));
      const swing = players.toSorted((a, b) => a.win - a.before - (b.win - b.before));
      if (swing[0].before - swing[0].win >= 25) swing[0].queasy = true;
      if (swing.at(-1).win - swing.at(-1).before >= 25) swing.at(-1).lucky = true;
    }
  }

  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Headless Chrome crashes on emoji in the favourite's animated row; automated browsers (screenshots) get them stripped.
  const safe = (html) =>
    navigator.webdriver ? html.replace(/[\p{Emoji_Presentation}️]/gu, "") : html;

  function render() {
    const box = document.querySelector("#players");
    const was = box.querySelector(".chips:not(.closing)");
    box.innerHTML = safe(
      players
        .map((p, i) => renderPlayer(p, i, { open: params.get("open"), top }))
        .join(""),
    );
    if (!calm()) {
      flies(box.querySelector("dd.loser"));
      rain(box.querySelector("dt.loser"));
      arcs(box.querySelector("dt.fav"));
      stars(box.querySelector("dt.lucky"));
    }
    const now = box.querySelector(".chips");
    if (!calm() && was?.dataset.player !== now?.dataset.player) {
      if (now) slide(now, true);
      const dd =
        was &&
        box.querySelector(
          `dd[data-player="${CSS.escape(was.dataset.player)}"]`,
        );
      if (dd) {
        dd.after(was);
        slide(was, false);
      }
    }
    const [, who, cat] =
      (params.get("fan") || "").match(/^(.*):([^:]+)$/) || [];
    const p = players.find((p) => p.player === who);
    const host = document.querySelector("#fan"),
      had = host.querySelector(".fan:not(.leaving)");
    const old = had && ringState(had),
      scroll = had?.scrollTop;
    host.innerHTML =
      p && p.odds.odds.some((o) => o.category === cat)
        ? renderFan(p, cat, { deck, seed, top })
        : "";
    const fan = host.firstElementChild;
    if (fan && had) fan.scrollTop = scroll;
    if (calm()) return fan && flyOuts(fan, -1);
    if (!fan) return had && (host.append(had), dealOut(had, box));
    if (!had) dealIn(fan, box);
    else if (had.dataset.player === fan.dataset.player) fanSwap(fan, old);
  }
  render();

  document.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip"),
      row = e.target.closest(".row");
    if (chip) {
      params.set("open", chip.dataset.player);
      params.set("fan", `${chip.dataset.player}:${chip.dataset.cat}`);
    } else if (e.target.closest(".fan .x")) {
      params.delete("fan");
    } else if (row) {
      const p = row.dataset.player;
      params.get("open") === p ? params.delete("open") : params.set("open", p);
      params.delete("fan");
    } else return;
    render();
  });
}
