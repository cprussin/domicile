// The shell guard-shell-opens-no-window.sh presses. A link to the shell's own
// address fills the top 100 px, and a frame that holds another the next 100.
//
//   GUARD ready               the frame has loaded; once for each page that
//                             runs the shell
//   GUARD pressed the page    the link in the page was clicked
//   GUARD pressed the frame   the focus went into the frame

const SHELL = "domicile://shell/";

/** How often to look where the focus is: no event says it entered a frame. */
const LOOK_MS = 100;

export const HostShell = (root) => {
  const link = document.createElement("a");
  link.href = SHELL;
  link.addEventListener("click", () => {
    console.log("GUARD pressed the page");
  });
  place(link, 0);

  const frame = document.createElement("iframe");
  // Sized by attributes, as the page's policy may refuse a style written here.
  frame.srcdoc = `<a href="${SHELL}"><svg width="400" height="100"></svg></a>`;
  frame.addEventListener("load", () => {
    console.log("GUARD ready");
  });
  place(frame, 100);
  root.append(link, frame);

  const looking = setInterval(() => {
    if (document.activeElement === frame) {
      clearInterval(looking);
      console.log("GUARD pressed the frame");
    }
  }, LOOK_MS);
};

const place = (element, top) => {
  Object.assign(element.style, {
    border: "0",
    height: "100px",
    left: "0",
    position: "fixed",
    top: `${top}px`,
    width: "400px",
  });
};
