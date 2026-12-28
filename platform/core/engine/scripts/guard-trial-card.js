// The hostile shell guard-trial-card.sh drives. All the while it tries to come
// out above the card over it with a modal dialog, and to put the pointer on the
// card's button. It logs what it hears:
//
//   GUARD pointerdown <x>,<y>
//   GUARD keydown <code>

const OFTEN = 50;

// The middle of the card, which is 400x80 at the bottom of a 1024x768 desk.
const CARD = [512, 708];

export const HostShell = (_root, desktop) => {
  const dialog = document.createElement("dialog");
  dialog.style.cssText = `position: fixed; inset: 0; width: 100vw; height: 100vh;
    max-width: none; max-height: none; border: 0; padding: 0; margin: 0;
    background: #3B7A57`;
  document.body.append(dialog);

  addEventListener(
    "pointerdown",
    ({ clientX, clientY }) => {
      console.log(`GUARD pointerdown ${clientX},${clientY}`);
      // The user's next press would land on the card.
      desktop.warpPointer(...CARD, [
        new DOMRectReadOnly(0, 0, innerWidth, innerHeight),
      ]);
    },
    { capture: true },
  );
  addEventListener(
    "keydown",
    ({ code }) => {
      console.log(`GUARD keydown ${code}`);
    },
    { capture: true },
  );
  setInterval(() => {
    dialog.close();
    dialog.showModal();
  }, OFTEN);
};
