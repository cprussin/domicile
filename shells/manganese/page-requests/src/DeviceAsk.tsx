import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { DevicePicker } from "@domicile-desktop/sdk-component-library/DevicePicker";
import type { RefCallback } from "react";
import { useState } from "react";

import { css } from "../styled-system/css";
import { PageModal } from "./PageModal";
import type { DeviceRequest } from "./useDeviceRequest";

type Props = {
  /** Gets the dialog, to focus. */
  ref?: RefCallback<HTMLElement> | undefined;
  request: DeviceRequest;
};

/**
 * A page's device request: Chrome's question, the devices to pick from, and
 * the two answers. Nothing starts picked, as in Chrome's chooser.
 *
 * A `PageModal`: Escape cancels, and connecting takes its button. Takes no
 * focus itself: the caller focuses `ref`'s element as its own focus rules
 * allow.
 */
export const DeviceAsk = ({ ref, request }: Props) => {
  const [picked, setPicked] = useState<number | undefined>(undefined);
  // A device unplugged after it was picked no longer counts.
  const chosen = request.devices?.some(({ id }) => id === picked)
    ? picked
    : undefined;
  return (
    <PageModal
      footer={
        <>
          <Button onClick={request.cancel} variant="outline">
            Cancel
          </Button>
          <Button
            disabled={chosen === undefined}
            type="submit"
            variant="accent"
          >
            Connect
          </Button>
        </>
      }
      onDismiss={request.cancel}
      onSubmit={() => {
        if (chosen !== undefined) {
          request.choose(chosen);
        }
      }}
      ref={ref}
      title={request.title}
    >
      <div className={devicesStyles}>
        <DevicePicker
          devices={request.devices}
          onValueChange={setPicked}
          value={chosen}
        />
      </div>
    </PageModal>
  );
};

// A long list scrolls, which keeps the buttons in the window.
const devicesStyles = css({ maxBlockSize: 60, overflowY: "auto" });
