import { useScreenRegion } from "@domicile-desktop/sdk-component-library/DisplayProvider";
import type { ToastManager } from "@domicile-desktop/sdk-component-library/Toaster";
import {
  TextToaster,
  Toaster,
} from "@domicile-desktop/sdk-component-library/Toaster";

import { css } from "../styled-system/css";

type Props = {
  /** Where `useSwitchShare` says who sees what. */
  manager: ToastManager;
  /** The screen to show on: the one with the keyboard. */
  screen: string;
  /** False while locked. */
  shown: boolean;
};

/**
 * What a share shows once it has moved, in `screen`'s bottom corner, clear of
 * the shared window's tag.
 */
export const ShareNotices = ({ manager, screen, shown }: Props) => {
  const region = useScreenRegion(screen);
  return (
    <Toaster.Provider limit={1} toastManager={manager}>
      {shown && (
        <div className={screenStyles} style={region}>
          <div className={cornerStyles}>
            <TextToaster label="Sharing" />
          </div>
        </div>
      )}
    </Toaster.Provider>
  );
};

// The screen's box. Clips, so a toast slides in from its screen's edge.
const screenStyles = css({
  inset: 0,
  overflow: "clip",
  pointerEvents: "none",
  position: "fixed",
  zIndex: "toast",
});

// Holds the toaster, which is fixed to its window's top corner, to this box,
// which has room for a notice of three lines.
const cornerStyles = css({
  "& > *": { pointerEvents: "auto" },
  blockSize: 28,
  insetBlockEnd: 0,
  insetInline: 0,
  position: "absolute",
  transform: "translateZ(0)",
});
