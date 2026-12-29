# Prints what the shell's page knows of the lock: whether its lock screen is
# up, how many characters its field draws, and each key it has heard since
# `lock-screen --watch`.
import asyncio
import json
import sys
import urllib.request

from websockets.asyncio.client import connect

WATCH = """(() => {
  const heard = (globalThis.__heard = []);
  for (const type of ["keydown", "keyup", "beforeinput"]) {
    window.addEventListener(type, (event) => {
      heard.push(event.key ?? event.data);
    }, true);
  }
  return "watching";
})()"""

STATE = """(() => {
  const field = document.querySelector("input[aria-label=Passphrase]");
  return JSON.stringify({
    heard: globalThis.__heard ?? null,
    locked: field !== null && field.closest("[inert]") === null,
    typed: field?.value.length ?? 0,
  });
})()"""


async def main():
    targets = json.load(urllib.request.urlopen("http://127.0.0.1:9222/json"))
    shell = next(t for t in targets if t["url"].startswith("domicile://shell"))
    async with connect(shell["webSocketDebuggerUrl"], max_size=None) as page:
        await page.send(json.dumps({
            "id": 1,
            "method": "Runtime.evaluate",
            "params": {
                "expression": WATCH if sys.argv[1:] == ["--watch"] else STATE,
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
    print(result["result"]["value"])


asyncio.run(main())
