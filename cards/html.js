let activeEffect = null;

export function signal(initial) {
  let value = initial;
  const subs = new Set();
  const read = () => {
    if (activeEffect) {
      subs.add(activeEffect);
      activeEffect.deps.add(subs);
    }
    return value;
  };
  read.set = (next) => {
    if (Object.is(value, next)) return;
    value = next;
    [...subs].forEach((fn) => fn());
  };
  return read;
}

export function effect(fn) {
  const runner = () => {
    if (runner.dead) return; // disposed mid-notification: don't resubscribe
    cleanup();
    const prev = activeEffect; // restore, so nested effects don't untrack the parent
    activeEffect = runner;
    try { fn(); } finally { activeEffect = prev; }
  };
  const cleanup = () => {
    runner.deps.forEach((subs) => subs.delete(runner));
    runner.deps.clear();
  };
  runner.deps = new Set();
  runner();
  return () => {
    runner.dead = true;
    cleanup();
  };
}

const MARKER = '__SLOT_';
const MATCH = new RegExp(`^<!--${MARKER}(\\d+)-->$`);
const views = new WeakSet();

export function html(strings, ...values) {
  const tpl = document.createElement('template');
  tpl.innerHTML = strings.reduce((acc, str, i) =>
    acc + str + (i < values.length ? `<!--${MARKER}${i}-->` : ''), ''
  );

  const fragment = tpl.content; // a fresh template per call, so no clone needed
  const disposers = [];
  let bound = 0;

  fragment.querySelectorAll('*').forEach((el) => {
    for (const { name, value } of [...el.attributes]) {
      const match = MATCH.exec(value);
      if (!match) continue;

      const val = values[match[1]];
      el.removeAttribute(name);
      bound++;

      if (name.startsWith('@')) {
        el.addEventListener(name.slice(1), val);
      } else if (typeof val === 'function') {
        disposers.push(effect(() => setAttr(el, name, val())));
      } else {
        setAttr(el, name, val);
      }
    }
  });

  // Bind text & child nodes
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_COMMENT);
  const comments = [];
  while (walker.nextNode()) comments.push(walker.currentNode);

  for (const anchor of comments) {
    if (!anchor.nodeValue.startsWith(MARKER)) continue;
    const val = values[anchor.nodeValue.slice(MARKER.length)];
    bound++;
    // The marker comment stays as the anchor: normalize() can't merge or drop it.

    let currentNodes = [];
    let childDisposers = [];

    const render = (v) => {
      childDisposers.forEach((d) => d());
      childDisposers = [];
      currentNodes.forEach((n) => n.remove());
      currentNodes = [];

      for (const item of [v].flat(Infinity)) {
        if (item == null || item === false) continue;
        let nodes;
        if (views.has(item)) {
          nodes = [...item.fragment.childNodes];
          childDisposers.push(item.dispose);
        } else if (item instanceof Node) {
          nodes = item.nodeType === 11 ? [...item.childNodes] : [item];
        } else {
          nodes = [document.createTextNode(String(item))];
        }
        currentNodes.push(...nodes);
        anchor.before(...nodes);
      }
    };

    if (typeof val === 'function') {
      disposers.push(effect(() => render(val())));
    } else {
      render(val);
    }
    disposers.push(() => childDisposers.forEach((d) => d())); // reach nested views
  }

  if (bound !== values.length) {
    throw new SyntaxError(
      'Unbound interpolation: quote attribute values (attr="${x}"), use whole values, and avoid textarea/title/style/script'
    );
  }

  const view = { fragment, dispose: () => disposers.forEach((d) => d()) };
  views.add(view);
  return view;
}

function setAttr(el, name, val) {
  const aria = name.startsWith('aria-'); // ARIA wants "true"/"false", not presence
  if (val == null || (val === false && !aria)) el.removeAttribute(name);
  else if (val === true && !aria) el.setAttribute(name, '');
  else el.setAttribute(name, val);
}