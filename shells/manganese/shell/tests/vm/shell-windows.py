# Prints each window the shell's page draws: its motion, whether hidden, the
# end of its page's address, and whether its page is the focused element;
# then the shell's long frames since `shell-windows --watch`, with the
# scripts that ran in them.
import asyncio
import json
import sys
import urllib.request

from websockets.asyncio.client import connect

# Keeps each long animation frame (main thread busy 150 ms or more) in the
# page, to read after a miss: what the shell was busy with, and when.
WATCH = """(() => {
  const long = (globalThis.__longFrames = []);
  new PerformanceObserver((list) => {
    for (const f of list.getEntries()) {
      if (f.duration < 150) continue;
      const end = f.startTime + f.duration;
      long.push({
        at: new Date(performance.timeOrigin + f.startTime)
          .toISOString().slice(11, 23),
        ms: Math.round(f.duration),
        blocking: Math.round(f.blockingDuration),
        styleAndLayout: Math.round(end - (f.styleAndLayoutStart || end)),
        render: Math.round(end - (f.renderStart || end)),
        allScripts: [f.scripts.length,
          Math.round(f.scripts.reduce((sum, s) => sum + s.duration, 0))],
        scripts: f.scripts
          .filter((s) => s.duration >= 20)
          .map((s) => [Math.round(s.duration), s.invoker,
            `${s.sourceFunctionName}@${s.sourceURL.slice(-24)}`
              + `:${s.sourceCharPosition}`,
            Math.round(s.forcedStyleAndLayoutDuration)]),
      });
      if (long.length > 100) long.shift();
    }
  }).observe({ type: "long-animation-frame", buffered: true });
  // Each time the shell takes a page out of its document or puts one in:
  // a move is both, and can reattach the page.
  const moves = (globalThis.__pageMoves = []);
  const pages = (nodes) => [...nodes].filter((n) => n.nodeType === 1)
    .reduce((count, n) => count + (n.localName === "webview")
      + n.querySelectorAll("webview").length, 0);
  new MutationObserver((records) => {
    for (const r of records) {
      const out = pages(r.removedNodes), into = pages(r.addedNodes);
      if (out + into > 0) {
        moves.push([new Date().toISOString().slice(11, 23), out, into,
          r.target.localName + "." + (r.target.className || "").slice(0, 20)]);
      }
      if (moves.length > 200) moves.shift();
    }
  }).observe(document.body, { childList: true, subtree: true });
  // How long each focus and blur takes: the shell moves the keyboard
  // between pages with them.
  const calls = (globalThis.__focusCalls = { slow: [], count: {} });
  for (const name of ["focus", "blur"]) {
    const original = HTMLElement.prototype[name];
    HTMLElement.prototype[name] = function (...args) {
      const start = performance.now();
      try {
        return original.apply(this, args);
      } finally {
        const ms = Math.round(performance.now() - start);
        const key = `${name} ${this.localName}`;
        calls.count[key] = (calls.count[key] ?? 0) + 1;
        if (ms >= 10) {
          calls.slow.push([new Date().toISOString().slice(11, 23), key, ms]);
          if (calls.slow.length > 200) calls.slow.shift();
        }
      }
    };
  }
  return "watching";
})()"""

STATE = """(async () => JSON.stringify({
  // Whether the page draws: a frame within two seconds.
  frames: await Promise.race([
    new Promise((done) => requestAnimationFrame(() => done(true))),
    new Promise((done) => setTimeout(() => done(false), 2000)),
  ]),
  active: document.activeElement?.localName ?? null,
  focus: document.hasFocus(),
  windows: [...document.querySelectorAll("[data-motion]")]
    .filter((e) => e.querySelector("webview") !== null)
    .map((e) => {
      const view = e.querySelector("webview");
      return [e.dataset.motion, e.hidden, (view.src ?? "").slice(-8),
        document.activeElement === view];
    }),
  long: globalThis.__longFrames ?? "not watched",
  pageMoves: globalThis.__pageMoves ?? "not watched",
  focusCalls: globalThis.__focusCalls ?? "not watched",
}, null, 1))()"""


async def main():
    targets = json.load(urllib.request.urlopen("http://127.0.0.1:9222/json"))
    shell = next(t for t in targets if t["url"] == "domicile://shell/")
    async with connect(shell["webSocketDebuggerUrl"], max_size=None) as page:
        await page.send(json.dumps({
            "id": 1,
            "method": "Runtime.evaluate",
            "params": {
                "expression": WATCH if sys.argv[1:] == ["--watch"] else STATE,
                "awaitPromise": True,
                "returnByValue": True,
            },
        }))
        while True:
            answer = json.loads(await page.recv())
            if answer.get("id") == 1:
                break
    result = answer["result"]
    if "exceptionDetails" in result:
        sys.exit(f"the shell's page threw: {result['exceptionDetails']}")
    print(result["result"].get("value"))


asyncio.run(main())
