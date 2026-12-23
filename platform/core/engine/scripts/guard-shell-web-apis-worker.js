// The worker guard-shell-web-apis.js shares memory with. Adds one to the
// first integer of the SharedArrayBuffer it is sent, then says whether it
// could read `api`.

addEventListener("message", ({ data: { api, memory } }) => {
  Atomics.add(memory, 0, 1);
  fetch(api)
    .then((response) => response.text())
    .then((text) => {
      postMessage(text === "ok");
    })
    .catch(() => {
      postMessage(false);
    });
});
