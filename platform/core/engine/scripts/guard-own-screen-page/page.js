// What guard-own-screen.sh has Domicile's own screen show in place of the real
// page: one color, with the button in the first 200x200 pixels. It answers with
// the permissions named after what it heard first, "clicks" and "keys", so the
// answer says whether the user's input reached it.

globalThis.askAboutShell = ({ id, permissions }) => {
  const color = "#8E4585";
  const button = 200;
  const heard = new Set();
  document.documentElement.style.background = color;
  addEventListener("click", (event) => {
    if (event.clientX < button && event.clientY < button) {
      globalThis.chrome.send("answer", [
        id,
        "agreed",
        permissions
          .map(({ permission }) => permission)
          .filter((permission) => heard.has(permission)),
      ]);
    } else {
      heard.add("clicks");
    }
  });
  addEventListener("keydown", () => {
    heard.add("keys");
  });
  globalThis.chrome.send("drew");
};

globalThis.chrome.send("ready");
