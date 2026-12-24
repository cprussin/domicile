// The app module guard-extension-search.sh runs with `run_app`. It says that it
// ran, and must keep its window.

export const main = (root) => {
  root.textContent = "an app";
  console.log("GUARD app-ran");
};
