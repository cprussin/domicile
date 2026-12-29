// Tells the worker which tab DevTools says it is open on, as React DevTools'
// panels ask before they reach their page.
//
// Read from `globalThis` because the repo's linter does not know the
// extension global `chrome`.
{
  const { devtools, runtime } = globalThis.chrome;
  runtime.sendMessage({ inspecting: String(devtools.inspectedWindow.tabId) });
}
