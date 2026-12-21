# Traces the engine's processes until /tmp/stop-trace appears, then writes
# to /tmp/shell-trace.txt each main thread's long tasks: where they were
# posted from and the work inside them. For a miss whose shell was busy.
import asyncio
import json
import os
import urllib.request
from collections import defaultdict

from websockets.asyncio.client import connect

CATEGORIES = [
    "toplevel",
    "mojom",
    "ipc",
    "cc",
    "gpu",
    "viz",
    "disabled-by-default-devtools.timeline",
]
MAINS = (
    "CrBrowserMain", "CrRendererMain", "CrGpuMain", "VizCompositorThread",
)
# Off to see the shell's own timing: sampling slows the page.
PROFILE = False
LONG = 100_000  # A long task: 100 ms, in microseconds.
INSIDE = 1_000  # Work inside a long task worth counting.


async def trace():
    version = urllib.request.urlopen("http://127.0.0.1:9222/json/version")
    url = json.load(version)["webSocketDebuggerUrl"]
    events = []
    targets = json.load(urllib.request.urlopen("http://127.0.0.1:9222/json"))
    shell = next(
        t for t in targets if t["url"] == "domicile://shell/"
    )
    async with connect(url, max_size=None) as browser, connect(
        shell["webSocketDebuggerUrl"], max_size=None
    ) as page:
        # The shell's JavaScript, sampled each millisecond.
        await page.send(json.dumps({"id": 1, "method": "Profiler.enable"}))
        if PROFILE:
            await page.send(json.dumps({"id": 2, "method": "Profiler.start"}))
        await browser.send(json.dumps({
            "id": 1,
            "method": "Tracing.start",
            "params": {
                "transferMode": "ReportEvents",
                "traceConfig": {
                    "includedCategories": CATEGORIES,
                    "recordMode": "recordContinuously",
                    "traceBufferSizeInKb": 100_000,
                },
            },
        }))
        while not os.path.exists("/tmp/stop-trace"):
            await asyncio.sleep(0.5)
        await page.send(json.dumps({"id": 3, "method": "Profiler.stop"}))
        while True:
            message = json.loads(await page.recv())
            if message.get("id") == 3:
                profile = message.get("result", {}).get("profile")
                break
        # The shell's code, to show what a profiled position runs.
        await page.send(json.dumps({
            "id": 4,
            "method": "Runtime.evaluate",
            "params": {
                "expression": "fetch('domicile://shell/shell.js')"
                ".then((r) => r.text())",
                "awaitPromise": True,
                "returnByValue": True,
            },
        }))
        while True:
            message = json.loads(await page.recv())
            if message.get("id") == 4:
                value = message["result"]["result"].get("value") or ""
                SOURCE.extend(value.split("\n"))
                break
        await browser.send(json.dumps({"id": 2, "method": "Tracing.end"}))
        while True:
            message = json.loads(await browser.recv())
            method = message.get("method")
            if method == "Tracing.dataCollected":
                events += message["params"]["value"]
            elif method == "Tracing.tracingComplete":
                break
    return events, profile


def named(event):
    args = event.get("args", {})
    data = args.get("data") or args.get("beginData") or {}
    extra = (
        data.get("functionName")
        or data.get("url", "")[-40:]
        or args.get("src_func")
        or ""
    )
    return f"{event['name']}{' ' + extra if extra else ''}"


def posted_from(task):
    args = task.get("args", {})
    where = args.get("src_func") or args.get("src") or ""
    return f"{args.get('src_file', '')}:{where}".strip(":")


def summary(events):
    threads, processes = {}, {}
    for e in events:
        if e.get("ph") != "M":
            continue
        if e["name"] == "thread_name":
            threads[(e["pid"], e["tid"])] = e["args"]["name"]
        elif e["name"] in ("process_name", "process_labels"):
            label = e["args"].get("name") or e["args"].get("labels", "")
            processes[e["pid"]] = f"{processes.get(e['pid'], '')} {label}"
    spans = defaultdict(list)
    end = 0
    for e in events:
        if e.get("ph") != "X" or "dur" not in e:
            continue
        end = max(end, e["ts"] + e["dur"])
        if threads.get((e["pid"], e["tid"])) in MAINS and e["dur"] >= INSIDE:
            spans[(e["pid"], e["tid"])].append(e)
    lines = []
    for key, found in sorted(spans.items()):
        tasks = [
            e for e in found
            if e["name"] == "ThreadControllerImpl::RunTask"
            and e["dur"] >= LONG
        ]
        if not tasks:
            continue
        busy = sum(t["dur"] for t in tasks) // 1000
        lines.append(
            f"== {threads[key]} pid {key[0]}{processes.get(key[0], '')}: "
            f"{len(tasks)} tasks over 100 ms, {busy} ms"
        )
        for task in sorted(tasks, key=lambda t: -t["dur"])[:12]:
            inside = sorted(
                (
                    e for e in found
                    if e is not task
                    and task["ts"] <= e["ts"] <= task["ts"] + task["dur"]
                ),
                key=lambda e: e["ts"],
            )
            lines.append(
                f"  -{(end - task['ts']) / 1e6:6.1f}s {task['dur'] // 1000}ms"
                f" (thread ran {task.get('tdur', -1000) // 1000}ms)"
                f" from {posted_from(task)}"
            )
            # The message it ran, if any, as the trace names it.
            for e in inside[:2]:
                args = json.dumps(e.get("args", {}))[:300]
                lines.append(f"      {e['name']} {args}")
            # The work inside, summed by name: nested work counts twice.
            total = defaultdict(lambda: [0, 0])
            for e in inside:
                total[named(e)[:90]][0] += e["dur"]
                total[named(e)[:90]][1] += 1
            for name, (dur, count) in sorted(
                total.items(), key=lambda item: -item[1][0]
            )[:10]:
                lines.append(f"      {dur // 1000}ms x{count} {name}")
    return "\n".join(lines) or "no long tasks"


SOURCE: list[str] = []


def code(node):
    """The shell's code at `node`'s position, or nothing."""
    frame = node["callFrame"]
    line, column = frame["lineNumber"], frame["columnNumber"]
    if not frame["url"].endswith("shell.js") or line >= len(SOURCE):
        return ""
    return SOURCE[line][max(0, column - 30):column + 90]


def where(node):
    frame = node["callFrame"]
    return (
        f"{frame['functionName'] or '(anonymous)'} "
        f"{frame['url'][-30:]}:{frame['lineNumber']}:{frame['columnNumber']}"
    )


def profiled(profile):
    """The shell's busiest functions: by their own time, and with callees."""
    nodes = {n["id"]: n for n in profile["nodes"]}
    parent = {}
    for n in profile["nodes"]:
        for child in n.get("children", []):
            parent[child] = n["id"]
    own, total = defaultdict(int), defaultdict(int)
    for sample, delta in zip(profile["samples"], profile["timeDeltas"]):
        own[where(nodes[sample])] += delta
        seen, at = set(), sample
        while at is not None:
            name = where(nodes[at])
            if name not in seen:
                seen.add(name)
                total[name] += delta
            at = parent.get(at)
    # Who called the busiest functions the engine runs for the shell.
    chains = defaultdict(lambda: defaultdict(int))
    for sample, delta in zip(profile["samples"], profile["timeDeltas"]):
        frame = nodes[sample]["callFrame"]
        if frame["url"] == "" and not frame["functionName"].startswith("("):
            stack, at = [], parent.get(sample)
            while at is not None and len(stack) < 6:
                stack.append(f"{where(nodes[at])} {code(nodes[at])}")
                at = parent.get(at)
            chains[frame["functionName"]]["\n    < ".join(stack)] += delta
    lines = []
    for name in sorted(chains, key=lambda n: -sum(chains[n].values()))[:4]:
        lines.append(f"== {name}, called from:")
        for chain, us in sorted(
            chains[name].items(), key=lambda i: -i[1]
        )[:3]:
            lines.append(f"  {us // 1000}ms {chain}")
    for title, counted in (("own", own), ("with callees", total)):
        lines.append(f"== shell JavaScript, {title}:")
        for name, us in sorted(counted.items(), key=lambda i: -i[1])[:30]:
            lines.append(f"  {us // 1000}ms {name}")
    return "\n".join(lines)


events, profile = asyncio.run(trace())
with open("/tmp/shell-trace.txt", "w") as out:
    out.write(f"{len(events)} events\n{summary(events)}\n")
    if profile is not None:
        out.write(f"{profiled(profile)}\n")
