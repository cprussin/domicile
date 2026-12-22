import { Button } from "@domicile-desktop/sdk-component-library/Button";
import {
  ChoiceList,
  RadioRow,
} from "@domicile-desktop/sdk-component-library/ChoiceRow";
import { CursorClickIcon } from "@phosphor-icons/react/dist/ssr/CursorClick";
import { FrameCornersIcon } from "@phosphor-icons/react/dist/ssr/FrameCorners";
import { SquaresFourIcon } from "@phosphor-icons/react/dist/ssr/SquaresFour";
import type { RefCallback } from "react";

import { css } from "../styled-system/css";
import { hstack } from "../styled-system/patterns";
import { HideReach } from "./hide-reach";

/** How many elements each reach hides, leaving out one there is no use for. */
export type HideCounts = {
  picked: number;
  section: number | undefined;
  similar: number | undefined;
};

type Props = {
  counts: HideCounts;
  /** Whether the page is private, so what is hidden goes with it. */
  isPrivate: boolean;
  onBack: () => void;
  onHide: () => void;
  onReach: (reach: HideReach) => void;
  reach: HideReach;
  /** The Hide button, which takes the window's keyboard. */
  ref?: RefCallback<HTMLElement> | undefined;
  site: string;
};

/** How much to hide of what is picked, and for how long that lasts. */
export const HideChoices = ({
  counts,
  isPrivate,
  onBack,
  onHide,
  onReach,
  reach,
  ref,
  site,
}: Props) => (
  <>
    <p className={hintStyles}>
      {isPrivate
        ? "Until the last private window closes."
        : "Every time you visit, until you show them again."}
    </p>
    <ChoiceList<HideReach>
      aria-label={`Hide on ${site}`}
      onValueChange={onReach}
      value={reach}
    >
      <RadioRow
        detail={here(counts.picked)}
        icon={<CursorClickIcon />}
        name="Only what you picked"
        value={HideReach.Picked}
      />
      {counts.similar !== undefined && (
        <RadioRow
          detail={here(counts.similar)}
          icon={<SquaresFourIcon />}
          name="Everything like it"
          value={HideReach.Similar}
        />
      )}
      {counts.section !== undefined && (
        <RadioRow
          detail={here(counts.section)}
          icon={<FrameCornersIcon />}
          name="The section around it"
          value={HideReach.Section}
        />
      )}
    </ChoiceList>
    <div className={buttonsStyles}>
      <Button onClick={onBack} size="sm" variant="ghost">
        Back
      </Button>
      <Button onClick={onHide} ref={ref} size="sm" variant="accent">
        Hide
      </Button>
    </div>
  </>
);

const here = (count: number): string => `${count.toLocaleString("en-US")} here`;

const hintStyles = css({ color: "muted", fontSize: "sm" });

const buttonsStyles = hstack({ gap: 2, justifyContent: "flex-end" });
