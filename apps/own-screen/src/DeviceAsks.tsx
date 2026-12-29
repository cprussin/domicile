import { DevicePicker } from "@domicile-desktop/sdk-component-library/DevicePicker";
import { useState } from "react";

import { css } from "../styled-system/css";
import { Answers } from "./Answers";
import type { SitePromptAnswer } from "./browser";
import { Sheet } from "./Sheet";
import { siteKind } from "./site-name";
import type { SiteDevice } from "./site-request";

type Props = {
  answered: boolean;
  device: SiteDevice;
  onAnswer: (answer: SitePromptAnswer) => void;
};

/** Asks which device a website may use. None is picked. */
export const DeviceAsks = ({
  answered,
  device: { devices, title },
  onAnswer,
}: Props) => {
  const [picked, setPicked] = useState<number | undefined>(undefined);
  // One unplugged after it was picked no longer counts.
  const chosen = devices?.find(({ id }) => id === picked);
  return (
    <Sheet
      actions={
        <Answers
          answered={answered}
          no="Cancel"
          onNo={() => {
            onAnswer({ kind: "deny" });
          }}
          onYes={
            chosen === undefined
              ? undefined
              : () => {
                  onAnswer({ choice: chosen.id, kind: "allow", text: "" });
                }
          }
          yes="Connect"
        />
      }
      width="narrow"
    >
      <h1 className={headingStyles}>{title}</h1>
      <p className={meansStyles}>
        It could control the device you pick, and read what is on it.
      </p>
      <div className={devicesStyles}>
        <DevicePicker
          devices={devices}
          onValueChange={setPicked}
          value={chosen?.id}
        />
      </div>
    </Sheet>
  );
};

/** Why Domicile asks, after "Domicile is asking". */
export const whyDevice = (origin: string): string =>
  `because ${siteKind(origin)} wants to use a device`;

// Never cut: a long address would hide what the site wants.
const headingStyles = css({
  fontSize: "2xl",
  fontWeight: "bold",
  overflowWrap: "anywhere",
});

const meansStyles = css({ fontSize: "md", marginBlockStart: 2.5 });

// One height, so a device that shows up never moves the answers under a press.
const devicesStyles = css({
  blockSize: 42,
  marginBlockStart: 4,
  overflowY: "auto",
});
