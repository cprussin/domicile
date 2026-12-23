// The shell guard-shell-package.sh serves, twice. Listening binds the channel,
// whose `hello` the guard reads. Its package lists nothing the two calls need.
export const HostShell = (_root, desktop) => {
  desktop.addEventListener("idlechanged", () => undefined);
  void said(
    "fetch",
    desktop.fetchWithCookies("https://localhost/", "GET", [], null, null),
  );
  void said("site", desktop.browserSiteFor("https://localhost/"));
};

const said = async (call, answer) => {
  try {
    await answer;
    console.log(`guard: ${call} was answered`);
  } catch (refusal) {
    console.log(`guard: ${call} was refused: ${refusal.message}`);
  }
};
