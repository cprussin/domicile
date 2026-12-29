// The shell guard-shell-package.sh serves, twice. Listening binds the channel,
// whose `hello` the guard reads. The fetch goes on, since the user may allow it
// later, for one of the two sites. What it stores is for the guard to see the second shell not find.
export const HostShell = (_root, desktop) => {
  console.log(`guard: found "${localStorage.getItem("left") ?? ""}" stored`);
  localStorage.setItem("left", "a secret");
  desktop.addEventListener("idlechanged", () => undefined);
  setInterval(() => {
    for (const [call, address] of [
      ["fetch", "https://localhost/"],
      ["other fetch", "https://other.localhost/"],
    ]) {
      void said(call, desktop.fetchWithCookies(address, "GET", [], null, null));
    }
  }, 500);
  void said("site", desktop.browserSiteFor("https://localhost/"));
};

const said = async (call, answer) => {
  try {
    await answer;
    console.log(`guard: ${call} was answered`);
  } catch (refusal) {
    // Without Blink's own words before it, which name the call.
    const why = refusal.message.replace(/^Failed to execute .*?': /, "");
    console.log(`guard: ${call} was refused: ${why}`);
  }
};
