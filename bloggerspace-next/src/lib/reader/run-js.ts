// Runs a JavaScript console example in the reader's own browser: an iframe without any access to
// this site (no cookies, no storage, no network) starts a Worker that is thrown away after at most
// two seconds. Text goes in, text comes out. Nothing is sent to a server.
// The two seconds start when the code starts: on a slow or busy device the browser can need several
// seconds just to open the frame and the Worker, so starting up has its own, longer limits.

const frameHTML = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-bsrunner'; worker-src blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<script nonce="bsrunner">
addEventListener('message', function start(event) {
  if (event.source !== parent || !event.ports[0]) return;
  removeEventListener('message', start);
  const port = event.ports[0];
  let worker, url, timer, ended = false;
  function finish(message) {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    if (worker) worker.terminate();
    if (url) URL.revokeObjectURL(url);
    port.postMessage(typeof message === 'string' ? message.slice(0,8200) : 'Invalid output.');
    port.close();
  }
  try {
    const script = new Blob([event.data.prefix,event.data.source,event.data.suffix], { type:'text/javascript' });
    url = URL.createObjectURL(script);
    worker = new Worker(url);
    worker.onmessage = e => {
      if (e.data !== 1) return finish(e.data);
      worker.onmessage = answer => finish(answer.data); // Only the first signal counts.
      clearTimeout(timer);
      timer = setTimeout(() => finish('Stopped after 2 seconds.'),2000);
    };
    worker.onerror = e => { e.preventDefault(); finish(e.message || 'JavaScript error. Check the syntax.'); };
    timer = setTimeout(() => finish('This device was too busy to start the example. Try again.'),8000);
    port.onmessage = () => finish('Stopped.');
  } catch { finish('Isolated execution unavailable in this browser.'); }
});
<\/script>`;

// No "use strict" here: an example must behave as it would in a plain script. One that wants the
// strict rules says so in its first line.
const prefix = String.raw`
((report, later, cancel, every, cancelEvery) => {
  const lines = [];
  let remaining = 8000, clipped = false;
  // Close to what Node.js prints, so that the answer in a blog and the output here agree.
  const show = (v, depth, seen) => {
    if (typeof v === 'string') return depth ? "'" + v + "'" : v;
    if (typeof v === 'function') return '[Function' + (v.name ? ': ' + v.name : ' (anonymous)') + ']';
    if (typeof v === 'bigint') return v + 'n';
    if (typeof v !== 'object' || v === null) return Object.is(v, -0) ? '-0' : String(v);
    if (v instanceof Error) return v.name + ': ' + v.message;
    if (v instanceof Promise) return 'Promise {}';
    if (v instanceof Date || v instanceof RegExp) return String(v);
    if (seen.has(v)) return '[Circular]';
    if (depth > 3) return Array.isArray(v) ? '[Array]' : '[Object]';
    seen.add(v);
    const each = (x) => show(x, depth + 1, seen);
    let out;
    if (Array.isArray(v)) out = v.length ? '[ ' + v.slice(0, 100).map(each).join(', ') + (v.length > 100 ? ', ...' : '') + ' ]' : '[]';
    else if (v instanceof Map) out = 'Map(' + v.size + ') {' + [...v].slice(0, 100).map(([k, x]) => ' ' + each(k) + ' => ' + each(x)).join(',') + ' }';
    else if (v instanceof Set) out = 'Set(' + v.size + ') {' + [...v].slice(0, 100).map((x) => ' ' + each(x)).join(',') + ' }';
    else {
      const kind = v.constructor && v.constructor !== Object && v.constructor.name ? v.constructor.name + ' ' : '';
      const keys = Object.keys(v).slice(0, 100);
      out = kind + (keys.length ? '{ ' + keys.map((k) => k + ': ' + each(v[k])).join(', ') + ' }' : '{}');
    }
    seen.delete(v);
    return out;
  };
  const text = (v) => { try { return show(v, 0, new Set()); } catch { return '[unprintable]'; } };
  const write = (...values) => {
    if (remaining < 1 || lines.length >= 100) { clipped = true; return; }
    const s = values.slice(0, 50).map(text).join(' ');
    lines.push(s.slice(0, remaining));
    if (s.length > remaining || values.length > 50) clipped = true;
    remaining -= s.length + 1;
  };
  // Timers are counted, so that the output is shown after the last of them has run.
  const waiting = new Set();
  const guarded = (fn, args) => { try { if (typeof fn === 'function') fn(...args); } catch (e) { write('Uncaught ' + text(e)); } };
  self.setTimeout = (fn, ms, ...args) => { const id = later(() => { waiting.delete(id); guarded(fn, args); }, ms); waiting.add(id); return id; };
  self.clearTimeout = (id) => { waiting.delete(id); cancel(id); };
  self.setInterval = (fn, ms, ...args) => { const id = every(() => guarded(fn, args), ms); waiting.add(id); return id; };
  self.clearInterval = (id) => { waiting.delete(id); cancelEvery(id); };
  self.addEventListener('unhandledrejection', (e) => { e.preventDefault(); write('Uncaught (in promise) ' + text(e.reason)); });
  const started = Date.now();
  const settle = () => {
    if (waiting.size && Date.now() - started < 1500) return void later(settle, 20);
    if (waiting.size) write('[A timer was still running. Stopped.]');
    report((lines.length ? lines.join('\n') : 'Finished. No console output.') + (clipped ? '\n[Output truncated]' : ''));
  };
  for (const name of ['fetch','XMLHttpRequest','WebSocket','WebTransport','EventSource',
    'Worker','SharedWorker','BroadcastChannel','indexedDB','caches','importScripts','postMessage']) {
    try { Object.defineProperty(self,name,{value:undefined,configurable:false,writable:false}); } catch {}
  }
  const console = Object.freeze({log:write,info:write,warn:write,error:write,debug:write,table:write});
  report(1); // The code starts now.
  (async function example() {
`;
const suffix = String.raw`
  })().then(() => later(settle, 20), (err) => { write('Uncaught ' + text(err)); later(settle, 20); });
})(self.postMessage.bind(self), self.setTimeout.bind(self), self.clearTimeout.bind(self), self.setInterval.bind(self), self.clearInterval.bind(self));
`;

export function runJS(source: string, signal?: AbortSignal): Promise<string> {
  if (source.length > 24000) return Promise.resolve("Example exceeds 24,000 characters.");
  if (signal?.aborted) return Promise.resolve("Stopped.");
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    // One invisible pixel, not `hidden`: Chrome runs a hidden frame at background priority, and on a
    // busy device its Worker then needs 15 seconds to start instead of half a second.
    frame.style.cssText = "position:fixed;left:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    frame.title = "Isolated example";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.referrerPolicy = "no-referrer";
    const { port1, port2 } = new MessageChannel();
    let ended = false;
    const finish = (message: string) => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      port1.close();
      frame.remove();
      resolve(message);
    };
    const stop = () => { port1.postMessage("stop"); finish("Stopped."); };
    const silent = () => finish("The example could not start. Try again.");
    let timer = setTimeout(silent, 10000);
    signal?.addEventListener("abort", stop, { once: true });
    port1.onmessage = (event) => finish(String(event.data));
    frame.onload = () => {
      if (ended) return;
      clearTimeout(timer);
      timer = setTimeout(silent, 11000); // Longer than both limits inside the frame together.
      frame.contentWindow?.postMessage({ prefix, source, suffix }, "*", [port2]);
    };
    frame.srcdoc = frameHTML;
    document.body.append(frame);
  });
}
