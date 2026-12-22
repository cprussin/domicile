// Fixture for guard-extension-move-tab.sh: tells the service worker once the page
// has loaded, so it moves a tab that has a page.
//
// Read from `globalThis` because the repo's linter does not know the
// extension global `chrome`.
globalThis.chrome.runtime.sendMessage({ kind: "loaded" });
