// The side panel's page, for guard-extension-side-panel.sh: logs the tab that
// chrome.tabs says the user is on, as a panel that works on the user's page
// asks it. In Chrome that is the page beside the panel, never the panel.
//
// Read from `globalThis` because the linter does not know the `chrome` global.
globalThis.chrome.tabs
  .query({ active: true, currentWindow: true })
  .then((found) => {
    console.log(`GUARD current tabs=${found.map(({ url }) => url).join(" ")}`);
  });
