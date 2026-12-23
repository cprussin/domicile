import { byteSize } from "@domicile-desktop/sdk-component-library/byte-size";
import { IconButton } from "@domicile-desktop/sdk-component-library/IconButton";
import { EjectIcon } from "@phosphor-icons/react/dist/ssr/Eject";
import type { ReactNode } from "react";

import { css } from "../styled-system/css";
import type { Drive } from "./drives";
import type { Space } from "./files-service";

type Props = {
  /** The button that goes to it. */
  children: ReactNode;
  drive: Drive;
  onEject: (drive: Drive) => void;
  /** Its room, once known. */
  space: Space | undefined;
};

/** A drive in the sidebar: how full it is, and a button to take it out. */
export const DriveItem = ({ children, drive, onEject, space }: Props) => (
  <div>
    <div className={rowStyles}>
      {children}
      {drive.hardware !== undefined && drive.path !== undefined && (
        <IconButton
          label={`Eject ${drive.name}`}
          onClick={() => {
            onEject(drive);
          }}
          size="sm"
        >
          <EjectIcon size={12} />
        </IconButton>
      )}
    </div>
    {space !== undefined && (
      <div className={spaceStyles}>
        <progress
          aria-label={`How full ${drive.name} is`}
          className={barStyles}
          max={space.total}
          value={space.total - space.free}
        />
        {byteSize(space.free)} free of {byteSize(space.total)}
      </div>
    )}
  </div>
);

const rowStyles = css({
  "& > :first-child": { flexGrow: 1, minInlineSize: 0 },
  alignItems: "center",
  display: "flex",
  gap: 1,
});

const spaceStyles = css({
  color: "muted",
  display: "grid",
  fontSize: "xs",
  gap: 1,
  paddingBlock: 1,
  // As far in as the drive's name.
  paddingInline: "{spacing.9} {spacing.2}",
});

const barStyles = css({
  "&::-webkit-progress-bar": { backgroundColor: "fillHover" },
  "&::-webkit-progress-value": { backgroundColor: "accent" },
  appearance: "none",
  blockSize: 1,
  borderRadius: "full",
  borderStyle: "none",
  inlineSize: "100%",
  overflow: "hidden",
});
