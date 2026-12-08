// Dev server for this static site: serves this folder unchanged, with live reload.
//   node serve.js [port]          run in the foreground (default 3000)
//   node serve.js [port] --start  replace any server on the port with a background one, check it, exit
//   node serve.js --check <url>   load a page and every file it uses; exit 1 on any failure
//   node serve.js --smoke         self-test: --start on a spare port, check it direct and behind a /px/ proxy
// HTML gets two scripts injected: one fills in the example hands from index.html's top
// comment when the URL has no query, one reloads on save. No redirects, all URLs relative,
// so it also works behind a path-prefix proxy.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn, execFileSync } = require("child_process");

const args = process.argv.slice(2);
const flag = f => args.includes(f);
const port = Number(args.find(a => /^\d+$/.test(a)) || 3000);
const root = __dirname;
const log = path.join(require("os").tmpdir(), `xmaspoker-serve-${port}.log`);
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
};

function serve() {
  const clients = new Set();
  let timer;
  fs.watch(root, { recursive: true }, (_, file) => {
    if (!file || /^(\.|remoter)/.test(file)) return;
    clearTimeout(timer);
    timer = setTimeout(() => clients.forEach(c => c.write("data: reload\n\n")), 100);
  });
  const send = (res, code, body, type = "text/plain; charset=utf-8") => {
    res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" });
    res.end(body);
  };
  const inject = html => {
    const q = (html.match(/Example:\s*(\?\S+)/) || [])[1];
    const example = q ? `<script>if (!location.search) history.replaceState(null, "", location.pathname + ${JSON.stringify(q)});</script>` : "";
    const reload = `<script>new EventSource("__reload").onmessage = () => location.reload();</script>`;
    return html.replace(/<head>/i, m => m + example).replace(/<\/body>/i, reload + "</body>");
  };
  http.createServer((req, res) => {
    let rel;
    try {
      rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    } catch {
      return send(res, 400, "Bad request");
    }
    if (rel.endsWith("/__reload")) {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      res.write("\n");
      clients.add(res);
      return req.on("close", () => clients.delete(res));
    }
    let file = path.join(root, rel);
    if (file !== root && !file.startsWith(root + path.sep)) return send(res, 404, "Not found");
    if (fs.statSync(file, { throwIfNoEntry: false })?.isDirectory()) file = path.join(file, "index.html");
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, "Not found");
      const type = types[path.extname(file).toLowerCase()] || "application/octet-stream";
      send(res, 200, type.startsWith("text/html") ? inject(data.toString()) : data, type);
    });
  })
    .on("error", e => (console.error(`serve.js: ${e.message}`), process.exit(1)))
    .listen(port, () => console.log(`Serving ${root} at http://localhost:${port}`));
}

// Loads `page` and every file it uses, the way a browser would. True if all are 200.
async function check(page) {
  let ok = true, html = "";
  const get = async (url, test = () => true) => {
    let status, good = false;
    const ctl = new AbortController();
    try {
      const r = await fetch(url, { redirect: "manual", signal: ctl.signal });
      const body = r.headers.get("content-type")?.startsWith("text/event-stream") ? "" : await r.text();
      good = r.status === 200 && test(body);
      status = r.status + (good ? "" : ` ${body.slice(0, 80).replace(/\s+/g, " ")}`);
    } catch (e) {
      status = `ERR ${e.cause?.code || e.message}`;
    }
    ctl.abort();
    console.log(`${good ? "ok  " : "FAIL"} ${status} ${url}`);
    ok &&= good;
  };
  await get(page, t => (html = t).includes("history.replaceState") && t.includes("?David="));
  const refs = [...html.matchAll(/(?:src=|href=|from )"([^"#]+)"/g)].map(m => m[1]);
  for (const ref of [...refs, "__reload", "cards/K♥.svg"]) await get(new URL(ref, page).href);
  return ok;
}

const listening = async () => fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Stops whatever node process listens on the port, starts a detached server, checks it.
async function start() {
  let pids = [];
  try {
    pids = execFileSync("lsof", ["-a", "-c", "node", "-ti", `tcp:${port}`, "-sTCP:LISTEN"]).toString().split(/\s+/).filter(Boolean);
  } catch {} // lsof exits 1 when nothing matches
  pids.forEach(p => process.kill(Number(p)));
  for (let i = 0; i < 20 && (await listening()); i++) await sleep(100);
  if (await listening()) throw `port ${port} is held by a non-node process`;
  const out = fs.openSync(log, "w");
  spawn(process.execPath, [__filename, String(port)], { detached: true, stdio: ["ignore", out, out] }).unref();
  for (let i = 0; i < 30 && !(await listening()); i++) await sleep(100);
  if (!(await check(`http://localhost:${port}/`))) throw `server failed; log:\n${fs.readFileSync(log, "utf8")}`;
  console.log(`${pids.length ? `Replaced old server (pid ${pids}). ` : ""}Local: http://localhost:${port}`);
}

async function smoke() {
  await start();
  // Stand-in for the phone link: serves us under /px/, 403 for anything else.
  const proxy = http.createServer((req, res) => {
    if (!req.url.startsWith("/px/")) return res.writeHead(403).end("Forbidden");
    http.get(`http://127.0.0.1:${port}${req.url.slice(3)}`, r => (res.writeHead(r.statusCode, r.headers), r.pipe(res)));
  });
  await new Promise(r => proxy.listen(0, "127.0.0.1", r));
  let ok = await check(`http://127.0.0.1:${proxy.address().port}/px/`);
  const r = await fetch(`http://127.0.0.1:${port}/%2e%2e/%2e%2e/etc/passwd`);
  console.log(`${r.status === 404 ? "ok  " : "FAIL"} ${r.status} traversal blocked`);
  ok &&= r.status === 404;
  execFileSync("lsof", ["-a", "-c", "node", "-ti", `tcp:${port}`, "-sTCP:LISTEN"]).toString().split(/\s+/).filter(Boolean).forEach(p => process.kill(Number(p)));
  console.log(ok ? "SMOKE PASS" : "SMOKE FAIL");
  return ok;
}

const run = fn => fn().then(ok => process.exit(ok === false ? 1 : 0), e => (console.error(`FAIL ${e}`), process.exit(1)));
if (flag("--check")) run(() => check(args[args.indexOf("--check") + 1]));
else if (flag("--smoke")) run(smoke);
else if (flag("--start")) run(start);
else serve();
