// Fills the login form guard-webview-login.sh asks for, as password managers
// do: sets each value and dispatches the events typing would, all untrusted.
// Then says which visits the profile's history has. `chrome` is off
// `globalThis` because the linter does not know it.
{
  const fill = (name, value) => {
    // The ask that is replaced has no username.
    const field = document.querySelector(`input[name=${name}]`);
    if (field !== null) {
      field.focus();
      field.setRangeText(value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }
  };
  fill("username", "alex");
  fill("password", "pä$$ <1>");

  globalThis.chrome.runtime.sendMessage("visits").then((visits) => {
    console.log(`GUARD visits login=${visits.login} site=${visits.site}`);
  });
}
