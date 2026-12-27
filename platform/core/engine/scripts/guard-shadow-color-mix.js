// The shell for guard-shadow-color-mix.sh. It animates shadows whose color mixes
// in `currentcolor`, holds each still, and reads the color's alpha back. It logs
// one line to the console, which the engine writes to its log:
//
//   GUARD shadows box=<start>,<half> text=... drop=... kept=... added=... plain=...
//
//   box, text, drop   a transition of `box-shadow`, `text-shadow` and
//                     `drop-shadow()` from the mix (alpha 0.5) to red (alpha 1)
//   kept              the same change as keyframes, which Blink reads another way
//   added             keyframes with no `from`, over a shadow with alpha 0.25
//   plain             a transition from a color that mixes nothing in
//
// A `none` is a value with no color in it.

const STYLES = `
  div { color: blue; }
  .box { box-shadow: 0 0 4px color-mix(in oklab, currentcolor 50%, transparent); }
  .text { text-shadow: 0 0 4px color-mix(in oklab, currentcolor 50%, transparent); }
  .drop { filter: drop-shadow(0 0 4px color-mix(in oklab, currentcolor 50%, transparent)); }
  .plain { box-shadow: 0 0 4px rgb(0 0 255 / 50%); }
  .added { box-shadow: 0 0 4px rgb(0 255 0 / 25%); }

  .on { transition: all 1000ms linear; }
  .box.on, .plain.on { box-shadow: 0 0 4px red; }
  .text.on { text-shadow: 0 0 4px red; }
  .drop.on { filter: drop-shadow(0 0 4px red); }
  .kept.on { animation: kept 1000ms linear; }
  .added.on { animation: added 1000ms linear; }

  @keyframes kept {
    from { box-shadow: 0 0 4px color-mix(in oklab, currentcolor 50%, transparent); }
    to { box-shadow: 0 0 4px red; }
  }
  @keyframes added {
    to { box-shadow: 0 0 4px color-mix(in oklab, currentcolor 50%, transparent); }
  }
`;

// The alpha of the first color in a computed value.
const alphaOf = (value) => {
  const color = /(\w+)\(([^()]*)\)/.exec(value);
  if (color === null) {
    return "none";
  }
  const [, name, parts] = color;
  const last = parts.split(/[,/]/).at(-1);
  const alpha = name === "rgba" || parts.includes("/") ? Number(last) : 1;
  return alpha.toFixed(2);
};

// Animates a `<div class=name>`, and reads its alpha at the start and halfway.
const alphasOf = (name, property) => {
  const element = document.createElement("div");
  element.classList.add(name);
  document.body.append(element);
  const read = () =>
    alphaOf(getComputedStyle(element).getPropertyValue(property));
  // Read, so that the change below starts from it.
  read();
  element.classList.add("on");
  const [animation] = element.getAnimations();
  if (animation === undefined) {
    return "none";
  }
  animation.pause();
  animation.currentTime = 0;
  const start = read();
  animation.currentTime = 500;
  return `${start},${read()}`;
};

export const HostShell = () => {
  const sheet = document.createElement("style");
  sheet.textContent = STYLES;
  document.head.append(sheet);
  // Nothing transitions before the page first draws.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const said = [
        `added=${alphasOf("added", "box-shadow")}`,
        `box=${alphasOf("box", "box-shadow")}`,
        `drop=${alphasOf("drop", "filter")}`,
        `kept=${alphasOf("kept", "box-shadow")}`,
        `plain=${alphasOf("plain", "box-shadow")}`,
        `text=${alphasOf("text", "text-shadow")}`,
      ];
      console.log(`GUARD shadows ${said.join(" ")}`);
    });
  });
};
