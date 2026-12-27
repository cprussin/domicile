import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { FilePicker } from "@domicile-desktop/sdk-component-library/FilePicker";
import type { FileRequest } from "@domicile-desktop/sdk-component-library/file-request";
import {
  DialogOrigin,
  useDialogPin,
} from "@domicile-desktop/sdk-component-library/ModalDialog";
import { STYLED_ROOT } from "@domicile-desktop/sdk-component-library/styled-root";
import { useSpringFrom } from "@domicile-desktop/sdk-component-library/useSpringFrom";
import { useContext, useRef } from "react";
import { css } from "../styled-system/css";
import type { Presence } from "./presence";

type Props = {
  /** Whether it is up; see {@link Presence}. */
  presence: Presence;
  request: FileRequest;
  /** The display to cover. Without it, the whole page. */
  screen: string | undefined;
};

/**
 * A `FilePicker` over `screen`, modal like `ModalDialog`: in a portal at the
 * dialogs' depth, with the rest of the page inert, but for the other screens
 * in a `PinnedDialog`. Its box takes the keyboard on open. It springs from `DialogOrigin`, as `ModalDialog` does.
 *
 * The picker answers every key and press itself, Escape included, so the
 * dialog never closes on its own.
 */
export const ModalFilePicker = ({ presence, request, screen }: Props) => {
  const { back, modality, popupFocused, region } = useDialogPin(screen);
  const box = useRef<HTMLInputElement>(null);
  const origin = useContext(DialogOrigin);
  const springFrom = useSpringFrom(origin);
  return (
    <BaseDialog.Root onOpenChange={stayOpen} {...modality} {...presence}>
      <BaseDialog.Portal {...STYLED_ROOT}>
        {/* The picker is the dialog; this box only places it. */}
        <BaseDialog.Popup
          className={regionStyles}
          data-origin={origin === undefined ? undefined : ""}
          initialFocus={box}
          onFocus={popupFocused}
          onPointerDown={back}
          ref={springFrom}
          role="presentation"
          style={region}
        >
          <FilePicker ref={box} request={request} />
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
};

/** Ignores base-ui's requests to close; see {@link ModalFilePicker}. */
const stayOpen = () => {
  // The picker cancels through its request.
};

// At the other dialogs' depth, over every window. The picker sits in the
// middle of this box, so moving the box springs the picker from its origin.
// No transition while starting, so setting the origin jumps there.
const regionStyles = css({
  "&[data-ending-style]": {
    transition:
      "opacity {durations.fast} {easings.in}, transform {durations.springs.snappy} {easings.springs.snappy}",
  },
  "&[data-origin]:is([data-starting-style], [data-ending-style])": {
    opacity: 0,
    transform: "translate(var(--origin-x), var(--origin-y)) scale(0.5)",
  },
  "&[data-starting-style]": {
    transition: "none",
  },
  inset: 0,
  position: "fixed",
  transition:
    "opacity {durations.normal} {easings.out}, transform {durations.springs.smooth} {easings.springs.smooth}",
  zIndex: "modal",
});
