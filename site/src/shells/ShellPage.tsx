import {
  describePermissions,
  madeBy,
  reportUrl,
  repositoryName,
  sourceUrl,
  versionLine,
} from "@domicile-desktop/shell-gallery/describe";
import type {
  GalleryIndex,
  GalleryShell,
} from "@domicile-desktop/shell-gallery/gallery-index";
import { CopyCommand } from "@domicile-desktop/site-kit/CopyCommand";
import type { ReactNode } from "react";
import { css } from "../../styled-system/css";
import { flex } from "../../styled-system/patterns";
import { LinkButton } from "../page/LinkButton";
import { ShellPicture } from "./ShellPicture";
import { ShellsLayout } from "./ShellsLayout";

type Props = { gallery: GalleryIndex; slug: string };

/** domicile-desktop.com/shells/<name>: one shell, or why it was taken down. */
export const ShellPage = ({ gallery, slug }: Props) => {
  const shell = gallery.shells.find((one) => one.slug === slug);
  const takenDown = gallery.takenDown.find((one) => one.slug === slug);
  if (shell !== undefined) {
    return (
      <Shell
        held={gallery.held.find((one) => one.slug === slug)}
        shell={shell}
      />
    );
  } else if (takenDown === undefined) {
    throw new Error(`no shell at ${slug}`);
  } else {
    return (
      <ShellsLayout lede="We took this shell down." title={takenDown.name}>
        <p className={noteStyles}>{takenDown.why}</p>
        <BackLink />
      </ShellsLayout>
    );
  }
};

type ShellProps = {
  held: GalleryIndex["held"][number] | undefined;
  shell: GalleryShell;
};

const Shell = ({ held, shell }: ShellProps) => (
  <ShellsLayout lede={`${shell.about} By ${madeBy(shell)}.`} title={shell.name}>
    <div className={runStyles}>
      <LinkButton href={`domicile-shell:${shell.slug}`}>
        Open in Domicile
      </LinkButton>
      {/* The version the page is about, which the gallery checked. npm may have
          a newer one. */}
      <CopyCommand command={`domicile ${shell.package}@${shell.version}`} />
    </div>
    <p className={noteStyles}>Shows it in Settings, where you can try it.</p>
    <ShellPicture pictures={shell.pictures} size="page" />
    <div className={columnsStyles}>
      <div className={stackStyles}>
        <Permissions shell={shell} />
      </div>
      <Panel title="Where it comes from">
        <Facts shell={shell} />
      </Panel>
    </div>
    {held === undefined ? undefined : (
      <p className={noteStyles}>
        Version {held.version} isn't here yet. It {held.why}.
      </p>
    )}
    <BackLink />
  </ShellsLayout>
);

const Permissions = ({ shell }: { shell: GalleryShell }) => {
  const { always, asked } = describePermissions(shell.permissions);
  return (
    <>
      <Panel title="It will ask to">
        <ul>
          {(asked.length === 0 ? ["Nothing"] : asked).map((words) => (
            <li className={rowStyles} key={words}>
              {words}
            </li>
          ))}
        </ul>
      </Panel>
      {always.length === 0 ? undefined : (
        <Panel title="It can also">
          <ul>
            {always.map((words) => (
              <li className={rowStyles} key={words}>
                {words}
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
};

const Facts = ({ shell }: { shell: GalleryShell }) => (
  <dl>
    <Fact name="Built from">
      <a className={linkStyles} href={sourceUrl(shell)}>
        {repositoryName(shell)}
      </a>
    </Fact>
    <Fact name="Version">{versionLine(shell)}</Fact>
    <Fact name="Last version we read">{shell.read}</Fact>
    <Fact name="License">{shell.license}</Fact>
    <Fact name="Something wrong?">
      <a className={linkStyles} href={reportUrl(shell)}>
        Report it
      </a>
    </Fact>
  </dl>
);

const Fact = ({ children, name }: { children: ReactNode; name: string }) => (
  <div className={rowStyles}>
    <dt className={factNameStyles}>{name}</dt>
    <dd className={factStyles}>{children}</dd>
  </div>
);

const Panel = ({ children, title }: { children: ReactNode; title: string }) => (
  <section>
    <h2 className={panelTitleStyles}>{title}</h2>
    <div className={panelStyles}>{children}</div>
  </section>
);

const BackLink = () => (
  <p className={noteStyles}>
    <a className={linkStyles} href="/shells">
      See every shell
    </a>
  </p>
);

const runStyles = flex({
  align: "center",
  gap: 3,
  marginBlockStart: 7,
  wrap: "wrap",
});

const columnsStyles = css({
  display: "grid",
  gap: 8,
  gridTemplateColumns: { md: "repeat(2, minmax(0, 1fr))" },
  marginBlockStart: 9,
});

const stackStyles = css({ alignContent: "start", display: "grid", gap: 8 });

const panelTitleStyles = css({
  fontFamily: "display",
  fontSize: "xl",
  fontWeight: "bold",
  letterSpacing: "tight",
  marginBlockEnd: 3,
});

const panelStyles = css({
  backgroundColor: "card",
  border: "1px solid {colors.border}",
  borderRadius: "xl",
  paddingBlock: 1,
  paddingInline: 4.5,
});

const rowStyles = css({
  "& + &": { borderBlockStart: "1px solid {colors.border}" },
  display: "flex",
  gap: 4,
  justifyContent: "space-between",
  paddingBlock: 3,
});

const factNameStyles = css({ color: "muted", flexShrink: 0 });

const factStyles = css({ overflowWrap: "anywhere", textAlign: "end" });

const linkStyles = css({
  _hover: { textDecoration: "underline" },
  color: "accent",
});

const noteStyles = css({ color: "muted", marginBlockStart: 6 });
