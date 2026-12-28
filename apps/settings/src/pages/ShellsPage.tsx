import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { EmptyState } from "@domicile-desktop/sdk-component-library/EmptyState";
import { Loading } from "@domicile-desktop/sdk-component-library/Loading";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";
import { SearchField } from "@domicile-desktop/sdk-component-library/SearchField";
import { ToggleGroup } from "@domicile-desktop/sdk-component-library/ToggleGroup";
import type {
  GalleryIndex,
  GalleryShell,
} from "@domicile-desktop/shell-gallery/gallery-index";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { StorefrontIcon } from "@phosphor-icons/react/dist/ssr/Storefront";
import { useState } from "react";

import { css } from "../../styled-system/css";
import { flex } from "../../styled-system/patterns";
import type { Report } from "../config-editor";
import type { Gallery } from "../gallery";
import type { SettingsHost } from "../host";
import { Notice } from "../Notice";
import { Page } from "../Page";
import { SettingRow } from "../SettingRow";
import { useGallery } from "../useGallery";
import { useShellTrial } from "../useShellTrial";
import { MadeDesktops } from "./MadeDesktops";
import { ShellDetail } from "./ShellDetail";
import { ShellPicture } from "./ShellPicture";
import { YourDesktop } from "./YourDesktop";

type Props = {
  title: string;
  gallery: Gallery;
  host: SettingsHost;
  /** Shows a shell, or the gallery for `undefined`. */
  onShell: (slug: string | undefined) => void;
  report: Report;
  /** The shell to show, or `undefined` for the gallery. */
  shell: string | undefined;
};

/** Shells other people made: every one by its picture, or the one opened. */
export const ShellsPage = ({
  gallery,
  host,
  onShell,
  report,
  shell: slug,
  title,
}: Props) => {
  const { failure, index, reload } = useGallery(gallery);
  const trying = useShellTrial(host, report);
  const onBack = () => {
    onShell(undefined);
  };
  const shell = index?.shells.find((one) => one.slug === slug);
  const takenDown = index?.takenDown.find((one) => one.slug === slug);
  if (shell !== undefined) {
    return (
      <ShellDetail
        host={host}
        onBack={onBack}
        report={report}
        shell={shell}
        trying={trying}
      />
    );
  } else if (takenDown === undefined) {
    return (
      <Page title={title}>
        {trying.trial !== undefined && (
          <YourDesktop trial={trying.trial} trying={trying} />
        )}
        <MadeDesktops host={host} report={report} trying={trying} />
        {index !== undefined && slug !== undefined && (
          <Notice>That shell isn't in the gallery.</Notice>
        )}
        <GalleryShells
          failure={failure}
          index={index}
          onShell={onShell}
          reload={reload}
        />
      </Page>
    );
  } else {
    return (
      <Page onBack={onBack} title={takenDown.name}>
        <Notice tone="danger">
          Domicile took this shell down. {takenDown.why}
        </Notice>
        {trying.trial !== undefined && trying.trial.shell !== MANGANESE && (
          <RowGroup title="Your desktop">
            <SettingRow
              hint={`If you use ${takenDown.name}, leave it. Your windows stay open.`}
              title={trying.trial.shell}
            >
              <Button
                loading={trying.busy === "manganese"}
                onClick={trying.useManganese}
                size="sm"
              >
                Switch to Manganese
              </Button>
            </SettingRow>
          </RowGroup>
        )}
      </Page>
    );
  }
};

type GalleryShellsProps = Omit<ReturnType<typeof useGallery>, "index"> & {
  index: GalleryIndex | undefined;
  onShell: (slug: string) => void;
};

const GalleryShells = ({
  failure,
  index,
  onShell,
  reload,
}: GalleryShellsProps) => {
  if (failure !== undefined) {
    return (
      <EmptyState
        action={
          <Button onClick={reload} size="sm" variant="outline">
            Try again
          </Button>
        }
        detail={failure instanceof Error ? failure.message : String(failure)}
        hint="Check your connection."
        title="Couldn't load the shells"
        tone="warning"
      />
    );
  } else if (index === undefined) {
    return <Loading>Loading shells…</Loading>;
  } else {
    return <Shells index={index} onShell={onShell} />;
  }
};

/** What the desktop calls Domicile's own shell. */
const MANGANESE = "Manganese";

const LAYOUTS = [
  { label: "Tiling", value: "tiling" },
  { label: "Floating", value: "floating" },
  { label: "Touch", value: "touch" },
];

type ShellsProps = {
  index: GalleryIndex;
  onShell: (slug: string) => void;
};

const Shells = ({ index, onShell }: ShellsProps) => {
  const [search, setSearch] = useState("");
  const [layout, setLayout] = useState<string | undefined>(undefined);
  const shown = index.shells.filter(
    (shell) =>
      (layout === undefined || shell.layouts.includes(layout)) &&
      `${shell.name} ${shell.about}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  return index.shells.length === 0 ? (
    <EmptyState
      hint="Shells people share show up here."
      icon={StorefrontIcon}
      title="No shells yet"
    />
  ) : (
    <>
      <div className={filtersStyles}>
        <div className={searchStyles}>
          <SearchField
            label="Search shells"
            onSearch={setSearch}
            search={search}
          />
        </div>
        <ToggleGroup
          label="Kind"
          onValueChange={setLayout}
          options={LAYOUTS}
          value={layout}
        />
      </div>
      {shown.length === 0 ? (
        <EmptyState
          hint="Try other words."
          icon={MagnifyingGlassIcon}
          title="No shell matches"
        />
      ) : (
        <ul className={gridStyles}>
          {shown.map((shell) => (
            <li key={shell.slug}>
              <ShellCard onShell={onShell} shell={shell} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
};

type ShellCardProps = {
  onShell: (slug: string) => void;
  shell: GalleryShell;
};

const ShellCard = ({
  onShell,
  shell: { about, name, pictures, slug },
}: ShellCardProps) => (
  <button
    className={cardStyles}
    onClick={() => {
      onShell(slug);
    }}
    type="button"
  >
    <ShellPicture pictures={pictures} />
    <span className={nameStyles}>{name}</span>
    <span className={aboutStyles}>{about}</span>
  </button>
);

const filtersStyles = flex({
  align: "center",
  gap: 3,
  justify: "space-between",
  wrap: "wrap",
});

const searchStyles = css({ flex: "1 1 {spacing.56}", maxInlineSize: 72 });

const gridStyles = css({
  columnGap: 5,
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax({spacing.52}, 1fr))",
  listStyle: "none",
  margin: 0,
  padding: 0,
  rowGap: 6,
});

const cardStyles = flex({
  _focusVisible: {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: 1,
  },
  _hover: { "& [data-picture]": { borderColor: "accent" } },
  backgroundColor: "transparent",
  border: "none",
  borderRadius: "lg",
  color: "inherit",
  cursor: "pointer",
  direction: "column",
  font: "inherit",
  inlineSize: "100%",
  padding: 0,
  textAlign: "start",
});

const nameStyles = css({
  fontSize: "sm",
  fontWeight: "semibold",
  marginBlockStart: 2.5,
});

const aboutStyles = css({
  color: "muted",
  fontSize: "ui",
  lineHeight: "normal",
});
