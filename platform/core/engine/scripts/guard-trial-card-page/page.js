// What guard-trial-card.sh has the trial's card show in place of the real page:
// a card of 400x80 that is all one button, which keeps the shell. It logs the
// names it was given, so the guard knows when it is up.

const SIZE = [400, 80];

globalThis.askAboutTrial = ({ trying, backTo }) => {
  document.documentElement.style.background = "#8E4585";
  addEventListener("click", () => {
    globalThis.chrome.send("answer", ["keep"]);
  });
  console.log(`GUARD card for ${trying}, back to ${backTo}`);
  globalThis.chrome.send("drew", SIZE);
};

globalThis.chrome.send("ready");
