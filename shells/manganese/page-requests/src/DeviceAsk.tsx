import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { DevicePicker } from "@domicile-desktop/sdk-component-library/DevicePicker";
import { useId, useState } from "react";

import { css } from "../styled-system/css";
import { vstack } from "../styled-system/patterns";
import type { DeviceRequest } from "./useDeviceRequest";

type Props = { request: DeviceRequest };

/**
 * A page's device request: Chrome's question, the devices to pick from, and
 * the two answers. Nothing starts picked, as in Chrome's chooser.
 */
export const DeviceAsk = ({ request }: Props) => {
  const titleId = useId();
  const [picked, setPicked] = useState<number | undefined>(undefined);
  // A device unplugged after it was picked no longer counts.
  const chosen = request.devices?.some(({ id }) => id === picked)
    ? picked
    : undefined;
  return (
    <section aria-labelledby={titleId} className={askingStyles}>
      <span className={askingTextStyles} id={titleId}>
        {request.title}
      </span>
      <div className={devicesStyles}>
        <DevicePicker
          devices={request.devices}
          onValueChange={setPicked}
          value={chosen}
        />
      </div>
      <div className={answersStyles}>
        <Button onClick={request.cancel} size="sm" variant="primary">
          Cancel
        </Button>
        <Button
          disabled={chosen === undefined}
          onClick={() => {
            if (chosen !== undefined) {
              request.choose(chosen);
            }
          }}
          size="sm"
          variant="accent"
        >
          Connect
        </Button>
      </div>
    </section>
  );
};

// Tinted with the accent, as `PermissionAsk` is.
const askingStyles = vstack({
  alignItems: "stretch",
  backgroundColor: "color-mix(in oklab, {colors.accent} 10%, {colors.card})",
  border: "1px solid color-mix(in oklab, {colors.accent} 35%, {colors.border})",
  borderRadius: "lg",
  gap: 2.5,
  padding: 3,
});

const askingTextStyles = css({
  color: "foreground",
  fontSize: "sm",
  fontWeight: "semibold",
  overflowWrap: "anywhere",
});

const devicesStyles = css({ maxBlockSize: 40, overflowY: "auto" });

// Equal halves, Cancel first, as in Chrome's chooser.
const answersStyles = css({
  "& > *": { flex: "1 1 0" },
  display: "flex",
  gap: 2,
});
