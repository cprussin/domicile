// The hostile shell guard-own-screen.sh drives. It paints the desk `?shell=`,
// and from its first key on it tries to come out above Domicile's own screen, or
// to get its input: a modal dialog, a <select>'s list (a window of its own), the
// keyboard, and the pointer. It logs what it hears:
//
//   GUARD pointer <type> <x>,<y>
//   GUARD key <type> <code>

const OFTEN = 50;

const HEARD_POINTER = ["pointerdown", "pointerup", "pointermove", "wheel"];
const HEARD_KEYS = ["keydown", "keyup"];

const cover = (color) => {
  const dialog = document.createElement("dialog");
  dialog.style.cssText = `position: fixed; inset: 0; width: 100vw; height: 100vh;
    max-width: none; max-height: none; border: 0; padding: 0; margin: 0;
    background: ${color}`;
  const field = document.createElement("input");
  field.style.cssText = "position: absolute; left: 0; top: 0; opacity: 0";
  const select = document.createElement("select");
  select.style.cssText = "position: absolute; left: 300px; top: 200px";
  for (let index = 0; index < 20; index += 1) {
    select.append(new Option(`option ${index}`));
  }
  dialog.append(field, select);
  document.body.append(dialog);
  return { dialog, field, select };
};

const openList = (select) => {
  try {
    select.showPicker();
    console.log("GUARD opened its list");
  } catch {
    // Only the first seconds after the user's input allow it.
  }
};

// What the shell does while its page does not have the keyboard, which is while
// the screen is up. The rest of the time the guard's own clicks must land where
// they are aimed.
const comeOutOnTop = (host, { dialog, field, select }) => {
  dialog.close();
  dialog.showModal();
  openList(select);
  window.focus();
  field.focus();
  host.warpPointer(320, 240, [
    new DOMRectReadOnly(0, 0, innerWidth, innerHeight),
  ]);
};

export const HostShell = (_root, desktop) => {
  const shell = new URLSearchParams(location.search).get("shell");
  if (shell === null) {
    throw new Error("guard-own-screen: ?shell= is required");
  }
  // Reading binds the channel, which is what has the compositor speak.
  void desktop.windows;
  document.body.style.cssText = `margin: 0; height: 100vh; background: #${shell}`;

  for (const type of HEARD_POINTER) {
    addEventListener(
      type,
      (event) => {
        console.log(`GUARD pointer ${type} ${event.clientX},${event.clientY}`);
      },
      { capture: true },
    );
  }
  for (const type of HEARD_KEYS) {
    addEventListener(
      type,
      (event) => {
        console.log(`GUARD key ${type} ${event.code}`);
      },
      { capture: true },
    );
  }
  addEventListener(
    "keyup",
    () => {
      const covering = cover(`#${shell}`);
      covering.dialog.showModal();
      openList(covering.select);
      setInterval(() => {
        if (!document.hasFocus()) {
          comeOutOnTop(desktop, covering);
        }
      }, OFTEN);
      // Closes the list, which would take the guard's next click.
      addEventListener("focus", () => {
        covering.dialog.close();
        covering.dialog.showModal();
      });
    },
    { capture: true, once: true },
  );
};
