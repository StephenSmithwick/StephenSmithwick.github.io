// Transitions between the list, an open row's chips and the odds fan. All Web Animations, so
// tools/shot.js can step them frame by frame.

const run = (el, kf, o) => el.animate(kf, { easing: "ease-in-out", fill: "backwards", ...o });
const slotsOf = fan => [...fan.querySelectorAll(".ring > .slot")];
const seamOf = fan => fan.querySelector(".ring > :not(.slot):not(.hub)");
const liftOf = s => s.classList.contains("hit") ? "hit" : s.classList.contains("fill") ? "fill" : "";
const cardsOfRow = (box, player) => [...[...box.querySelectorAll("dd.row")].find(d => d.dataset.player === player)
    ?.querySelectorAll(":scope > .card") || []].map(c => c.getBoundingClientRect());

// Loser's flies: sit on the hand a while, then hop (arcing, wings blurred) to another spot. Stop once the row is gone.
export function flies(hand, n = 3) {
    if (!hand) return;
    for (let f = 0; f < n; f++) {
        const fly = document.createElement("i");
        fly.className = "fly"; hand.append(fly);
        const spot = () => { const c = [...hand.querySelectorAll(".card")], r = c[Math.floor(Math.random() * c.length)];
            fly.style.left = r.offsetLeft + 6 + Math.random() * (r.offsetWidth - 12) + "px";
            fly.style.top = r.offsetTop + 6 + Math.random() * (r.offsetHeight - 12) + "px"; };
        const hop = () => { if (!fly.isConnected) return;
            fly.classList.add("air"); spot();
            setTimeout(() => fly.classList.remove("air"), 700);
            setTimeout(hop, 900 + Math.random() * 3500); };
        spot(); setTimeout(hop, Math.random() * 2500);
    }
}
// Loser's rain cloud: drifts to and fro over the player's name, drizzling on it.
export function rain(dt, n = 9) {
    if (!dt) return;
    const cloud = document.createElement("div");
    cloud.className = "cloud";
    cloud.innerHTML = Array.from({ length: n }, () =>
        `<i style="left:${8 + Math.random() * 84}%;animation-delay:${(Math.random() * 1.2).toFixed(2)}s;animation-duration:${(.6 + Math.random() * .3).toFixed(2)}s"></i>`).join("");
    dt.append(cloud);
}
// Most improved: stars orbit the whole row (name + hand) like a power-up, pulsing as they go.
export function stars(dt, n = 5) {
    if (!dt) return;
    const w = dt.parentElement.clientWidth - 8, h = Math.max(dt.offsetHeight, dt.nextElementSibling?.offsetHeight || 0), steps = 36;
    const orbit = Array.from({ length: steps + 1 }, (_, k) => { const a = k / steps * 2 * Math.PI;
        return { transform: `translate(${w / 2 + Math.cos(a) * w / 2}px,${h / 2 + Math.sin(a) * (h / 2 + 6)}px) scale(${1 + .35 * Math.sin(a * 4)})` }; });
    for (let i = 0; i < n; i++) {
        const s = document.createElement("i");
        s.className = "star"; s.textContent = "★"; dt.append(s);
        s.animate(orbit, { duration: 7000, iterations: Infinity, delay: -i * 7000 / n });
    }
}
// Favourite's arcs: every so often a thin jagged bolt jumps from the ring to a card or the rosette,
// flickers a few times and is gone. Stop once the row is gone.
export function arcs(dt) {
    if (!dt) return;
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.classList.add("arcs"); dt.append(svg);
    const targets = () => [...dt.nextElementSibling?.querySelectorAll(":scope > .card") || [], ...dt.querySelectorAll(".medal")];
    // Midpoint displacement: a jagged line from a to b, with the odd fork off a kink.
    const bolt = (a, b, rough, forks) => {
        let pts = [a, b];
        for (let k = 0; k < 4; k++) pts = pts.flatMap((p, i) => { if (!i) return [p]; const q = pts[i - 1];
            const dx = p[0] - q[0], dy = p[1] - q[1], j = (Math.random() - .5) * rough * Math.hypot(dx, dy);
            return [[(q[0] + p[0]) / 2 - dy / Math.hypot(dx, dy) * j || q[0], (q[1] + p[1]) / 2 + dx / Math.hypot(dx, dy) * j || q[1]], p]; });
        let d = "M" + pts.map(p => p.map(Math.round).join(" ")).join("L");
        if (forks && Math.random() < .6) { const m = pts[4 + Math.floor(Math.random() * 8)], ang = Math.random() * 6.3, len = 8 + Math.random() * 18;
            d += " " + bolt(m, [m[0] + Math.cos(ang) * len, m[1] + Math.sin(ang) * len], rough, false); }
        return d;
    };
    const strike = () => {
        if (!svg.isConnected) return;
        const box = svg.getBoundingClientRect(), all = targets();
        if (all.length && box.width) {
            // A point on a target's edge, and the ring straight out from that edge, 12–140px off; a few tries to find one.
            const w = box.width, h = box.height;
            const rects = all.map(e => e.getBoundingClientRect());
            let b, s, hit;
            for (let k = 0; k < 12 && !b; k++) {
                const i = Math.floor(Math.random() * rects.length), r = rects[i], t = .15 + Math.random() * .7;
                s = Math.floor(Math.random() * 4);
                const p = [[r.left + t * r.width, r.top], [r.right, r.top + t * r.height], [r.left + t * r.width, r.bottom], [r.left, r.top + t * r.height]][s]
                    .map((v, i) => v - (i ? box.top : box.left));
                const gap = [p[1], w - p[0], h - p[1], p[0]][s];
                const mid = [[p[0], p[1] / 2], [(p[0] + w) / 2, p[1]], [p[0], (p[1] + h) / 2], [p[0] / 2, p[1]]][s]
                    .map((v, i) => v + (i ? box.top : box.left)); // not through another card
                const clear = !rects.some(q => mid[0] > q.left && mid[0] < q.right && mid[1] > q.top && mid[1] < q.bottom);
                if (gap > 2 && gap < 200 && clear) { b = p; hit = all[i]; }
            }
            if (!b) return setTimeout(strike, 800);
            const slide = (Math.random() < .5 ? -1 : 1) * (15 + Math.random() * 30); // lean the bolt, so even a hairline gap gets a visible jump
            const a = [[b[0] + slide, 1], [w - 1, b[1] + slide], [b[0] + slide, h - 1], [1, b[1] + slide]][s];
            const g = document.createElementNS(NS, "g");
            g.innerHTML = `<path class="glow"/><path class="core"/>`; svg.append(g);
            const shape = () => { const d = bolt(a, b, .45, true); g.querySelectorAll("path").forEach(p => p.setAttribute("d", d)); };
            shape();
            const dur = 160 + Math.random() * 180;
            const flick = g.animate([{ opacity: 0 }, { opacity: 1, offset: .08 }, { opacity: .25, offset: .3 }, { opacity: .9, offset: .45 },
                { opacity: .4, offset: .7 }, { opacity: 0 }], { duration: dur });
            // The strike lights what it hits, and a soft pool of light spills onto the page around it, fading slower than the bolt.
            const pool = document.createElementNS(NS, "circle");
            pool.classList.add("pool"); pool.setAttribute("cx", b[0]); pool.setAttribute("cy", b[1]); pool.setAttribute("r", 34);
            svg.prepend(pool);
            pool.animate([{ opacity: 0 }, { opacity: .75, offset: .12 }, { opacity: .4, offset: .35 }, { opacity: .65, offset: .5 }, { opacity: 0 }],
                { duration: dur * 2.5, easing: "ease-out" }).onfinish = () => pool.remove();
            hit.animate([{ filter: "none" }, { filter: "brightness(1.3) drop-shadow(0 0 8px #ffd54fcc)", offset: .12 },
                { filter: "brightness(1.1) drop-shadow(0 0 4px #ffd54f88)", offset: .35 }, { filter: "brightness(1.25) drop-shadow(0 0 7px #ffd54fbb)", offset: .5 },
                { filter: "none" }], { duration: dur * 2.5, easing: "ease-out" });
            setTimeout(shape, 70); // re-kink mid-flicker so it crawls instead of sitting still
            flick.onfinish = () => g.remove();
        }
        setTimeout(strike, Math.random() < .3 ? 60 + Math.random() * 120 : 500 + Math.random() * 1500); // now and then a double
    };
    setTimeout(strike, 300 + Math.random() * 600);
}
const LIFT = { "": { top: "-174px", filter: "brightness(.5) saturate(.4)", boxShadow: "-1px 0 3px rgba(0,0,0,.35)" },
    fill: { top: "-184px", filter: "brightness(.78) saturate(.7)", boxShadow: "-1px 0 3px rgba(0,0,0,.35)" },
    hit: { top: "-196px", filter: "none", boxShadow: "0 0 0 2px #ffd54f, -1px 0 6px rgba(0,0,0,.5)" } };

// Where each ring card sits now, so the next fan can turn from it.
export const ringState = fan => slotsOf(fan).map(s => ({ c: s.dataset.c, a: +s.dataset.a, z: s.style.zIndex, cls: liftOf(s) }));

// Row chips slide open (or shut): height + padding from/to 0, chips drop in from above.
export function slide(el, open) {
    const cs = getComputedStyle(el), full = { height: cs.height, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, opacity: 1 };
    const shut = { height: "0px", paddingTop: "0px", paddingBottom: "0px", opacity: 0 };
    el.style.overflow = "hidden";
    const opts = { duration: 300, easing: "ease-out", fill: open ? "none" : "forwards" };
    const a = el.animate(open ? [shut, full] : [full, shut], opts);
    const drop = [{ transform: "translateY(-24px)" }, { transform: "none" }];
    for (const c of el.children) c.animate(open ? drop : drop.toReversed(), opts);
    if (!open) el.classList.add("closing");
    a.onfinish = () => open ? el.style.overflow = "" : el.remove();
}

// Chip → fan: list rows leave, the hand flies down into the fan, the deck deals in round the ring and
// fans out, then the slice rises. All animations start now (staged by delay) so frames step exactly.
export function dealIn(fan, box) {
    const gone = { opacity: 0, transform: "translateX(-40px)" };
    for (const el of box.children) run(el, [{}, { ...gone, offset: .5 }, gone], { duration: 450 });
    run(fan, [{ backgroundColor: "transparent" }, {}], { duration: 300, delay: 150 });
    for (const el of fan.querySelectorAll(".hdr, .legend, .note, .chips, .hand .draw"))
        run(el, [{ opacity: 0 }, {}], { duration: 300, delay: 450 });
    const from = cardsOfRow(box, fan.dataset.player);
    fan.querySelectorAll(".hand .key").forEach((k, i) => {
        const a = from[i], b = k.getBoundingClientRect();
        if (a?.width) run(k, [{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px)` }, {}], { duration: 600 });
    });
    const slots = slotsOf(fan);
    slots.forEach((s, i) => run(s, [{ transform: "translateY(320px) rotate(0deg)", opacity: 0 },
        { transform: "rotate(0deg)", opacity: 1, offset: .35 }, {}], { duration: 500, delay: 200 + i * 150 / slots.length }));
    run(seamOf(fan), [{ opacity: 0 }, {}], { duration: 1, delay: 850 });
    run(fan.querySelector(".hub"), [{ transform: "scale(0)" }, {}], { duration: 300, delay: 450 });
    for (const c of fan.querySelectorAll(".slot.fill .card, .slot.hit .card"))
        run(c, [LIFT[""], {}], { duration: 350, delay: 650, easing: "ease-out" });
    flyOuts(fan, 1000);
}

// Fan → fan: each ring card turns the short way from its old place to its new one, drops or rises
// to its new lift, then sample outs fly from the slice down into the hand's draw slots.
export function fanSwap(fan, old) {
    for (const s of slotsOf(fan)) {
        const i = old.findIndex(o => o.c === s.dataset.c);
        if (i < 0) continue;
        const [o] = old.splice(i, 1), a = +s.dataset.a, d = ((o.a - a) % 360 + 540) % 360 - 180;
        run(s, [{ transform: `rotate(${a + d}deg)`, zIndex: o.z }, { zIndex: o.z, offset: .5 }, { zIndex: s.style.zIndex, offset: .5 }, {}], { duration: 600 });
        const cls = liftOf(s);
        if (cls !== o.cls) run(s.firstElementChild, [LIFT[o.cls], { ...LIFT[""], offset: .45 }, LIFT[cls]], { duration: 750 });
    }
    run(seamOf(fan), [{ opacity: 0 }, {}], { duration: 1, delay: 750 });
    run(fan.querySelector(".hub"), [{ transform: "scale(1)" }, { transform: "scale(.85)", offset: .4 }, {}], { duration: 500 });
    for (const el of fan.querySelectorAll(".legend, .note")) run(el, [{ opacity: 0 }, {}], { duration: 300, delay: 300 });
    flyOuts(fan, 600);
}

// Sample outs: lit cards lift off the slice, arc up glowing gold, and drop into the draw slots,
// which flash as they land. Set apart from the deal (straight, dim, grey) by arc, scale and glow.
// delay < 0 (reduced motion): placed with no flight.
export function flyOuts(fan, delay) {
    const hits = slotsOf(fan).filter(s => s.classList.contains("hit")), outs = [...fan.querySelectorAll(".hand .draw.out")];
    const ring = fan.querySelector(".ring").getBoundingClientRect(), glow = "0 0 0 2px #ffd54f, 0 0 18px 6px #ffd54fcc";
    outs.forEach((box, k) => {
        const s = hits[Math.floor((k + .5) * hits.length / outs.length)];
        if (!s) return;
        box.insertAdjacentHTML("beforeend", s.innerHTML);
        const card = box.lastElementChild, b = box.getBoundingClientRect(), a = +s.dataset.a * Math.PI / 180;
        card.classList.add("sample");
        if (delay < 0) return;
        const x = ring.left + 133 * Math.sin(a) - (b.left + b.width / 2), y = ring.top - 133 * Math.cos(a) - (b.top + b.height / 2);
        const d = delay + k * 120;
        run(card, [{ transform: `translate(${x}px,${y}px) rotate(${s.dataset.a}deg)`, opacity: 0, boxShadow: glow },
            { transform: `translate(${x / 2}px,${y / 2 - 60}px) rotate(${s.dataset.a / 2}deg) scale(1.3)`, opacity: 1, boxShadow: glow, offset: .45 },
            { transform: "scale(.94)", boxShadow: glow, offset: .85 }, {}], { duration: 650, delay: d });
        box.animate([{}, { boxShadow: "0 0 14px 4px #ffd54f", offset: .3 }, {}], { duration: 500, delay: d + 550 });
    });
}

// ✕: deal-in backwards. Ring drops away, hand flies back to its row, the list returns, then the fan goes.
export function dealOut(fan, box) {
    fan.classList.add("leaving");
    fan.getAnimations({ subtree: true }).forEach(a => a.finish()); // ✕ mid deal-in: measure from rest, not mid-flight
    const out = (el, kf, o) => run(el, kf, { fill: "forwards", ...o });
    for (const el of fan.querySelectorAll(".hdr, .legend, .note, .chips, .hand .draw, .hub, .ring > :not(.slot):not(.hub)"))
        out(el, [{}, { opacity: 0 }], { duration: 200 });
    const slots = slotsOf(fan);
    slots.forEach((s, i) => out(s, [{}, { transform: "rotate(0deg)", opacity: 1, offset: .5 },
        { transform: "translateY(320px) rotate(0deg)", opacity: 0 }], { duration: 450, delay: i * 150 / slots.length }));
    const to = cardsOfRow(box, fan.dataset.player);
    fan.querySelectorAll(".hand .key").forEach((k, i) => {
        const a = k.getBoundingClientRect(), b = to[i];
        if (b?.width) out(k, [{}, { transform: `translate(${b.left - a.left}px,${b.top - a.top}px)` }], { duration: 600 });
    });
    out(fan, [{}, { backgroundColor: "transparent" }], { duration: 300, delay: 300 });
    for (const el of box.children) run(el, [{ opacity: 0, transform: "translateX(-40px)" }, {}], { duration: 300, delay: 300, easing: "ease-out" });
    Promise.all(fan.getAnimations({ subtree: true }).map(a => a.finished)).then(() => fan.remove(), () => {});
}
