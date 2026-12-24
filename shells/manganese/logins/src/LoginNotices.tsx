import { TOP_BAR } from "@domicile-desktop/manganese-bar/TopBar";
import { useScreenRegion } from "@domicile-desktop/sdk-component-library/DisplayProvider";
import type { ToastManager } from "@domicile-desktop/sdk-component-library/Toaster";
import {
  TextToaster,
  Toaster,
} from "@domicile-desktop/sdk-component-library/Toaster";

import { css } from "../styled-system/css";

type Props = {
  /** Where `useLogins` says what became of a login. */
  manager: ToastManager;
  /** The screen to show on: the one with the keyboard. */
  screen: string;
  /** False while locked. */
  shown: boolean;
};

/** What became of the last login, in the top corner under `screen`'s bar. */
export const LoginNotices = ({ manager, screen, shown }: Props) => {
  const region = useScreenRegion(screen);
  return (
    <Toaster.Provider limit={1} toastManager={manager}>
      {shown && (
        <div className={screenStyles} style={region}>
          <div className={underBarStyles} style={{ insetBlockStart: TOP_BAR }}>
            <TextToaster label="Logins" />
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

// Holds the toaster, which is fixed to its window's corner, to this box.
const underBarStyles = css({
  "& > *": { pointerEvents: "auto" },
  insetBlockEnd: 0,
  insetInline: 0,
  position: "absolute",
  transform: "translateZ(0)",
});
