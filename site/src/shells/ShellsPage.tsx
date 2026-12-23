import type { GalleryIndex } from "@domicile-desktop/shell-gallery/gallery-index";

import { css } from "../../styled-system/css";
import { captured } from "../media/captured";
import { ShellPicture } from "./ShellPicture";
import { ShellsLayout } from "./ShellsLayout";

/** domicile-desktop.com/shells: every shell in the gallery, by its picture. */
export const ShellsPage = ({ gallery }: { gallery: GalleryIndex }) => (
  <ShellsLayout
    lede="Every picture has the same three windows open. The shell draws the rest. Try one, and go back if you don't like it."
    title="Same windows. Pick the desktop around them."
  >
    <ul className={gridStyles}>
      <Card
        about="Ours. Tabs, tiles and the keyboard."
        href="/manganese"
        name="Manganese"
        picture={manganesePicture()}
      />
      {gallery.shells.map(({ about, name, slug }) => (
        <Card about={about} href={`/shells/${slug}`} key={slug} name={name} />
      ))}
      <li>
        <a className={shareStyles} href="/shells/share">
          <span className={shareTitleStyles}>Yours could be here</span>
          <span>Share a shell you made.</span>
        </a>
      </li>
    </ul>
  </ShellsLayout>
);

type CardProps = {
  about: string;
  href: string;
  name: string;
  picture?: string | undefined;
};

const Card = ({ about, href, name, picture }: CardProps) => (
  <li>
    <a className={cardStyles} href={href}>
      <ShellPicture picture={picture} size="card" />
      <span>
        <span className={nameStyles}>{name}</span>
        <span className={aboutStyles}>{about}</span>
      </span>
    </a>
  </li>
);

const manganesePicture = (): string | undefined => {
  const media = captured("manganese-hero");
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

const gridStyles = css({
  columnGap: 6,
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 20rem), 1fr))",
  marginBlockStart: 11,
  rowGap: 10,
});

const cardStyles = css({ display: "grid", gap: 3.5 });

const nameStyles = css({
  display: "block",
  fontFamily: "display",
  fontSize: "xl",
  fontWeight: "bold",
  letterSpacing: "tight",
});

const aboutStyles = css({ color: "muted", display: "block" });

const shareStyles = css({
  _hover: { borderColor: "accent" },
  aspectRatio: "16 / 10",
  backgroundColor:
    "color-mix(in srgb, {colors.accent} 16%, {colors.background})",
  border: "1px solid transparent",
  borderRadius: "xl",
  display: "flex",
  flexDirection: "column",
  gap: 1.5,
  justifyContent: "flex-end",
  padding: 7,
});

const shareTitleStyles = css({
  fontFamily: "display",
  fontSize: "2xl",
  fontWeight: "bold",
  letterSpacing: "tight",
});
