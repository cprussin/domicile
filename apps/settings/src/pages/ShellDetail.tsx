import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";
import {
  describePermissions,
  madeBy,
  reportUrl,
  repositoryName,
  sourceUrl,
  versionLine,
} from "@domicile-desktop/shell-gallery/describe";
import type { GalleryShell } from "@domicile-desktop/shell-gallery/gallery-index";
import type { ReactNode } from "react";

import { css } from "../../styled-system/css";
import { flex } from "../../styled-system/patterns";
import type { Report } from "../config-editor";
import type { SettingsHost } from "../host";
import { Page } from "../Page";
import { SettingRow } from "../SettingRow";
import type { Trying } from "../useShellTrial";
import { ShellPicture } from "./ShellPicture";

type Props = {
  host: SettingsHost;
  onBack: () => void;
  report: Report;
  shell: GalleryShell;
  trying: Trying;
};

/** One shell: its picture, what it will ask for and where it comes from. */
export const ShellDetail = ({ host, onBack, report, shell, trying }: Props) => {
  const { always, asked } = describePermissions(shell.permissions);
  const open = (url: string) => () => {
    host.openUrl(url).catch(report("Couldn't open the page"));
  };
  return (
    <Page onBack={onBack} title={shell.name}>
      <p className={aboutStyles}>
        {shell.about} By {madeBy(shell)}.
      </p>
      <div className={tryStyles}>
        <Button
          disabled={trying.busy !== undefined}
          loading={trying.busy === "try"}
          onClick={() => {
            trying.tryShell(shell.package, shell.version);
          }}
        >
          Try it
        </Button>
        <span className={aboutStyles}>
          Your windows stay open, and you can go back at any time.
        </span>
      </div>
      <ShellPicture pictures={shell.pictures} />
      <RowGroup title="It will ask to">
        <Lines lines={asked.length === 0 ? ["Nothing"] : asked} />
      </RowGroup>
      {always.length > 0 && (
        <RowGroup title="It can also">
          <Lines lines={always} />
        </RowGroup>
      )}
      <RowGroup title="Where it comes from">
        <Fact title="Built from">
          <Button onClick={open(sourceUrl(shell))} size="sm" variant="ghost">
            {repositoryName(shell)}
          </Button>
        </Fact>
        <Fact title="Version">{versionLine(shell)}</Fact>
        <Fact title="Last version we read">{shell.read}</Fact>
        <Fact title="License">{shell.license}</Fact>
        <Fact title="Something wrong?">
          <Button onClick={open(reportUrl(shell))} size="sm" variant="ghost">
            Report it
          </Button>
        </Fact>
      </RowGroup>
    </Page>
  );
};

const Lines = ({ lines }: { lines: readonly string[] }) => (
  <ul className={linesStyles}>
    {lines.map((line) => (
      <li key={line}>{line}</li>
    ))}
  </ul>
);

const Fact = ({ children, title }: { children: ReactNode; title: string }) => (
  <SettingRow title={title}>
    <span className={factStyles}>{children}</span>
  </SettingRow>
);

const aboutStyles = css({ color: "muted", fontSize: "sm", margin: 0 });

const tryStyles = flex({ align: "center", gap: 3, wrap: "wrap" });

const linesStyles = css({
  display: "grid",
  fontSize: "sm",
  gap: 3,
  listStyle: "none",
  margin: 0,
  padding: 0,
});

const factStyles = css({ color: "muted", fontSize: "sm" });
