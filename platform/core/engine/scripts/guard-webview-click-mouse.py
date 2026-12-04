#!/usr/bin/env python3
"""Click at one point of the engine's window over the DevTools protocol.

The guards are headless and software-composited, so there is no real pointer.
guard_webview_devtools.py explains why a press dispatched this way is
hit-tested like a platform one.

Coordinates are CSS pixels from the shell window's top left; the hit test, not
this script, decides which widget the press reaches.

It sends a press and a release. The press moves focus; the release keeps a
held button from affecting later readings. The release carries the same
`button`, because Blink pairs them by button.

The button is an argument: guard-webview-routed-link.sh compares a left press
(follows the link in place) with a middle press (opens a second window).

`--move` moves the pointer there instead, with nothing held, so it hovers.
guard-webview-target-url.sh uses it.

`--drag-to X` moves the held button to X before the release, and `--meta`
holds Meta through the press, drag and release. guard-webview-meta-press.sh
uses both: Meta+drag is how a shell moves and resizes windows.
"""

import argparse
import sys

from guard_webview_devtools import command, connect, shell_target

# `button` names the button the event is about; `buttons` is the mask held
# during it (1 primary, 2 secondary, 4 auxiliary). A press needs a non-empty
# mask. Secondary opens a context menu.
BUTTONS = {"left": 1, "middle": 4, "right": 2}
NONE_HELD = 0
# The protocol's modifier bits: Alt 1, Ctrl 2, Meta 4, Shift 8.
NO_MODIFIERS = 0
META = 4


def click(connection, x, y, button="left", modifiers=NO_MODIFIERS):
    """Press and release `button` at (x, y), and return both responses."""
    return [
        command(
            connection,
            1,
            "Input.dispatchMouseEvent",
            pressing(x, y, button, modifiers),
        ),
        command(
            connection,
            2,
            "Input.dispatchMouseEvent",
            releasing(x, y, button, modifiers),
        ),
    ]


def drag(connection, x, y, to_x, button="left", modifiers=NO_MODIFIERS):
    """Press `button` at (x, y), move it held to (to_x, y) and release it there."""
    return [
        command(
            connection,
            1,
            "Input.dispatchMouseEvent",
            pressing(x, y, button, modifiers),
        ),
        command(
            connection,
            2,
            "Input.dispatchMouseEvent",
            dragging(to_x, y, button, modifiers),
        ),
        command(
            connection,
            3,
            "Input.dispatchMouseEvent",
            releasing(to_x, y, button, modifiers),
        ),
    ]


def move(connection, x, y):
    """Move the pointer to (x, y) with nothing held, and return the response."""
    return command(connection, 1, "Input.dispatchMouseEvent", moving(x, y))


def moving(x, y):
    """Build the event for the pointer arriving at (x, y) with nothing held."""
    # No click count: a move is no part of a click.
    return dict(mouse_event("mouseMoved", x, y, "none", NONE_HELD), clickCount=0)


def pressing(x, y, button="left", modifiers=NO_MODIFIERS):
    """Build the event for `button` going down at (x, y)."""
    return mouse_event("mousePressed", x, y, button, BUTTONS[button], modifiers)


def dragging(x, y, button="left", modifiers=NO_MODIFIERS):
    """Build the event for the pointer reaching (x, y) with `button` held."""
    return mouse_event("mouseMoved", x, y, button, BUTTONS[button], modifiers)


def releasing(x, y, button="left", modifiers=NO_MODIFIERS):
    """Build the event for `button` going up at (x, y), with nothing held."""
    return mouse_event("mouseReleased", x, y, button, NONE_HELD, modifiers)


def mouse_event(kind, x, y, button, held, modifiers=NO_MODIFIERS):
    return {
        "type": kind,
        "x": x,
        "y": y,
        "button": button,
        "buttons": held,
        "modifiers": modifiers,
        # Set clickCount: it defaults to 0, and a page can tell a 0-count press
        # from a click.
        "clickCount": 1,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument(
        "--x", type=int, required=True, help="CSS pixels from the window's left"
    )
    parser.add_argument(
        "--y", type=int, required=True, help="CSS pixels from the window's top"
    )
    parser.add_argument(
        "--button",
        choices=sorted(BUTTONS),
        default="left",
        help="which button to press; middle asks for a second window, right for a menu",
    )
    parser.add_argument(
        "--move",
        action="store_true",
        help="move the pointer there with nothing held instead of clicking",
    )
    parser.add_argument(
        "--drag-to",
        type=int,
        help="CSS pixels from the window's left to drag the held button to",
    )
    parser.add_argument(
        "--meta",
        action="store_true",
        help="hold Meta through the press, any drag and the release",
    )
    arguments = parser.parse_args()
    modifiers = META if arguments.meta else NO_MODIFIERS

    connection = connect(shell_target(arguments.port))
    if arguments.move:
        answers = [move(connection, arguments.x, arguments.y)]
    elif arguments.drag_to is not None:
        answers = drag(
            connection,
            arguments.x,
            arguments.y,
            arguments.drag_to,
            arguments.button,
            modifiers,
        )
    else:
        answers = click(
            connection, arguments.x, arguments.y, arguments.button, modifiers
        )
    connection.close()

    for answer in answers:
        if "error" in answer:
            raise SystemExit("the engine refused the event: %s" % answer["error"])
    if arguments.move:
        print("moved the pointer to %d,%d" % (arguments.x, arguments.y), flush=True)
    elif arguments.drag_to is not None:
        print(
            "dragged the %s button from %d,%d to %d,%d%s"
            % (
                arguments.button,
                arguments.x,
                arguments.y,
                arguments.drag_to,
                arguments.y,
                " with Meta held" if arguments.meta else "",
            ),
            flush=True,
        )
    else:
        print(
            "clicked the %s button at %d,%d"
            % (arguments.button, arguments.x, arguments.y),
            flush=True,
        )


if __name__ == "__main__":
    try:
        main()
    except OSError as failure:
        sys.exit("could not reach the engine's debugging port: %s" % failure)
