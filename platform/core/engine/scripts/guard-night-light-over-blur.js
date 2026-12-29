// The shell guard-night-light-over-blur.sh drives: `?color=` everywhere, with
// a backdrop filter over all of it that leaves a gray as it is.
//
// `HostShell` is called by the document Domicile writes, once the module has
// loaded.

export const HostShell = () => {
  const color = new URLSearchParams(location.search).get("color");
  if (color === null) {
    throw new Error("guard-night-light-over-blur: ?color= is required");
  } else {
    document.body.style.margin = "0";
    document.body.style.height = "100vh";
    document.body.style.background = `#${color}`;
    const glass = document.createElement("div");
    glass.style.position = "fixed";
    glass.style.inset = "0";
    glass.style.backdropFilter = "blur(20px) saturate(180%)";
    document.body.append(glass);
  }
};
