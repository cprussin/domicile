// Entry point: `Shell` takes the desktop and mounts Atlas into it.

import type { Shell as ShellModule } from "@domicile-desktop/sdk/shell";
import { mount } from "@domicile-desktop/sdk-react/mount";
import { themeDialogs } from "@domicile-desktop/showcase-kit/dialog-theme";

import { Desktop } from "./Desktop";

import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@fontsource/national-park/500.css";
import "@fontsource/national-park/700.css";
import "@fontsource/national-park/800.css";
import "./atlas.css";

export { options } from "./options";

const mounted = mount(Desktop);

export const Shell: ShellModule = (root, domicile) => {
  themeDialogs({
    accent: "#5a3a22",
    background: "#fbf8ec",
    font: "'National Park'",
    foreground: "#1d1b16",
    light: true,
    radius: "5px",
  });
  mounted(root, domicile);
};
