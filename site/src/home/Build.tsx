import { readFileSync } from "node:fs";
import { join } from "node:path";

import { css } from "../../styled-system/css";
import { CodeBlock } from "../code/CodeBlock";
import { REPO_ROOT } from "../docs/pages";
import type { Captured } from "../media/captured";
import { captured } from "../media/captured";
import { Media } from "../media/Media";
import { Chapter } from "./Chapter";
import { ShellPicker } from "./ShellPicker";
import { SHOWCASE } from "./shells";

/** The example shell's desktop, as the quickstart has it whole. */
const DESKTOP = (() => {
  const shell = readFileSync(
    join(REPO_ROOT, "examples", "shells", "react", "shell.tsx"),
    "utf8",
  );
  const start = shell.indexOf("/** Every window side by side");
  const end = shell.indexOf("\n};\n", start);
  if (start === -1 || end === -1) {
    throw new Error("Build: the example shell's Desktop has moved");
  }
  return shell.slice(start, end + 3);
})();

/** A still of `media`, if it has one. */
const pictureOf = (media: Captured): string | undefined => {
  switch (media.kind) {
    case "video": {
      return media.poster;
    }
    case "picture": {
      return media.png;
    }
    case "missing": {
      return undefined;
    }
  }
};

/** Manganese, then the showcase desktops, for as many as are captured. */
const SHELLS = (() => {
  const picture = pictureOf(captured("manganese-hero"));
  return picture === undefined
    ? SHOWCASE
    : [
        {
          name: "Manganese",
          picture,
          pitch:
            "Ours: tiling and tabs, a launcher, and everything else a desktop needs.",
        },
        ...SHOWCASE,
      ];
})();

/** Writing a desktop of your own, and swapping it in while it runs. */
export const Build = ({ heading }: { heading?: "h1" | "h2" }) => (
  <Chapter
    heading={heading}
    id="build"
    lede="The bar, the tiling, the look: on Domicile they're a web app you write, in React or plain JavaScript. Manganese is one. Swap yours in while the desktop runs, and every window stays open."
    title="Write your own desktop."
  >
    <ShellPicker shells={SHELLS} />
    <div className={pairStyles}>
      <div className={codeStyles}>
        <p className={captionStyles}>A whole desktop, every window tiled:</p>
        <CodeBlock code={DESKTOP} language="tsx" />
      </div>
      <figure className={figureStyles}>
        <Media
          alt="SuperTuxKart beside a terminal aquarium, then a new shell loads and stacks them while both keep going"
          name="live-swap"
        />
        <figcaption className={captionStyles}>
          A new shell loads. The game and the aquarium never stop.
        </figcaption>
      </figure>
    </div>
    <p>
      <a href="/docs/shells/quickstart">Write one in five minutes</a>
    </p>
  </Chapter>
);

const pairStyles = css({
  alignItems: "start",
  display: "grid",
  gap: 6,
  gridTemplateColumns: { lg: "1fr 1fr" },
});
const codeStyles = css({ display: "grid", gap: 2, minInlineSize: 0 });
const figureStyles = css({ display: "grid", gap: 2, margin: 0 });
const captionStyles = css({ color: "muted", fontSize: "sm" });
