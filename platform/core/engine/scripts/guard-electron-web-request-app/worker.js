// Started as a dedicated, a shared and a service worker. Asks for what the app
// cancels, and says what happened on the port it is given: a shared worker's by
// "connect", the others' by "message".
for (const given of ["connect", "message"]) {
  addEventListener(given, async ({ ports: [port] }) => {
    const fetched = await fetch("/blocked").then(
      () => "loaded",
      () => "blocked",
    );
    const socket = await new Promise((resolve) => {
      const opening = new WebSocket("/blocked");
      opening.addEventListener("open", () => resolve("opened"));
      opening.addEventListener("error", () => resolve("blocked"));
    });
    port.postMessage({ fetched, socket });
  });
}
