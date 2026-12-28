// Shell module for guard-desktop-geometry.sh. Its window is resized while it
// loads. Then it binds the control channel and logs its own size and density,
// but never reports them; the engine must.
//
//   GUARD resized                       the window's new size reached the page,
//                                       which has not laid out since
//   GUARD listening                     the channel is bound
//   GUARD geometry width=… height=… ratio=…
//                                       what this page measures once drawn, at
//                                       load and on every resize

const WIDTH = 900;
const HEIGHT = 700;

// Measuring lays the page out, so its next `resize` counts. The element then
// has it need layout again, as a shell drawing its first windows does. No frame
// is drawn before the module has loaded.
console.log(`GUARD opened width=${window.innerWidth}`);
document.body.append(document.createElement("div"));
window.resizeTo(WIDTH, HEIGHT);
// A media query knows the new size without laying the page out.
while (!window.matchMedia(`(width: ${WIDTH}px)`).matches) {
  await new Promise((resolve) => setTimeout(resolve, 10));
}
console.log("GUARD resized");

export const HostShell = (_root, desktop) => {
  const host = desktop;
  if (host === null || host === undefined) {
    throw new Error(
      "guard-desktop-geometry: no desktop was handed to Shell, so this document" +
        " was not served by the forked engine",
    );
  }
  // Adding a listener binds the channel (DomicileHost::AddedEventListener).
  host.addEventListener("displayschanged", () => undefined);
  // After a frame, as a resize reaches `innerWidth` only once the page lays
  // out. Again on every resize: a startup infobar can shrink the window after
  // the first line, and the engine reports the new size too.
  const report = () => {
    requestAnimationFrame(() => {
      setTimeout(() => {
        console.log(
          `GUARD geometry width=${window.innerWidth} height=${window.innerHeight}` +
            ` ratio=${window.devicePixelRatio}`,
        );
      });
    });
  };
  window.addEventListener("resize", report);
  report();
  console.log("GUARD listening");
};
