// What guard-trial-card.sh has the trial's card show in place of the real page:
// a card of 400x80 that is all one button, which keeps the shell. One that takes
// changes asks for one at a key instead. It logs the names it was given, so the
// guard knows when it is up.

globalThis.askAboutTrial = ({ trying, backTo, changes }) => {
  document.documentElement.style.background = "#8E4585";
  if (changes === null) {
    addEventListener("click", () => {
      globalThis.chrome.send("answer", ["keep"]);
    });
  } else {
    addEventListener("keydown", ({ code }) => {
      globalThis.chrome.send("answer", ["change", code]);
    });
  }
  console.log(`GUARD card for ${trying}, back to ${backTo}`);
  globalThis.chrome.send("drew", [400, 80]);
};

globalThis.chrome.send("ready");
