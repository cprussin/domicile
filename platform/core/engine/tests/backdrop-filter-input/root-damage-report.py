#!/usr/bin/env python3
"""Counts the draws whose root damage covered the whole output, from a trace.

For the check in docs/HARDWARE-CHECKS.md#input-latency-under-backdrop-filters:

    traceconv json backdrop-filter.pftrace backdrop-filter.json
    ./root-damage-report.py backdrop-filter.json

Reads a trace in Chromium's JSON trace event format, an object holding
`traceEvents`. Each `disabled-by-default-viz.quads` snapshot is one draw; its
root render pass is the last of `render_passes`, and its `output_rect` and
`damage_rect` are `[x, y, width, height]`. Damage outside the output is not
counted, so a damage rect larger than the output reads as the whole output.
"""

import argparse
import json
import statistics

QUADS_CATEGORY = "disabled-by-default-viz.quads"


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("trace", help="a trace in JSON trace event format")
    args = parser.parse_args()
    with open(args.trace, encoding="utf-8") as trace:
        events = json.load(trace)["traceEvents"]
    print(report([root_damage(event) for event in events if is_draw(event)]))


def is_draw(event):
    """Whether `event` is a `viz.quads` snapshot of one drawn frame."""
    return event.get("cat") == QUADS_CATEGORY and event.get("ph") == "O"


def root_damage(event):
    """The share of the output the root pass's damage covered, from 0 to 1."""
    root = event["args"]["snapshot"]["render_passes"][-1]
    output = root["output_rect"]
    return clipped_area(root["damage_rect"], output) / (output[2] * output[3])


def clipped_area(rect, bounds):
    """The area of `rect` inside `bounds`, both `[x, y, width, height]`."""
    width = min(rect[0] + rect[2], bounds[0] + bounds[2]) - max(rect[0], bounds[0])
    height = min(rect[1] + rect[3], bounds[1] + bounds[3]) - max(rect[1], bounds[1])
    return max(width, 0) * max(height, 0)


def report(shares):
    """Two lines: how many draws damaged the whole output, and the median share.

    Says "nothing measured" for a trace with no draw, as the log summary in
    `lib-backdrop-filter-input.sh` does.
    """
    if not shares:
        return "root damage: nothing measured"
    whole = sum(1 for share in shares if share == 1)
    return (
        f"root damage: whole output on {whole} of {len(shares)} draws\n"
        f"root damage: median {statistics.median(shares) * 100:.1f}% of the output"
    )


if __name__ == "__main__":
    main()
