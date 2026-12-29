// Asks the page's server for `/marked` with the page's query, which the server
// logs: guard-extension-first-page.sh reads it as this script having run.
// A block, so its names stay its own rather than the page's globals.
{
  const mark = new Image();
  mark.src = `/marked${location.search}`;
}
