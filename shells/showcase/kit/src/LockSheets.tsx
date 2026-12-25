import { useLocked } from "@domicile-desktop/sdk-react/session";
import type { ReactNode } from "react";

import type { Screen } from "./floating";

type Props = {
  screens: readonly Screen[];
  /** What the first screen's sheet asks. */
  children: (first: Screen) => ReactNode;
};

/** A `[data-locked]` sheet over every screen while the desk is locked. */
export const LockSheets = ({ children, screens }: Props) =>
  useLocked() === true
    ? screens.map((screen, index) => (
        <div
          data-locked=""
          key={screen.name}
          style={{
            height: screen.height,
            left: screen.x,
            position: "absolute",
            top: screen.y,
            width: screen.width,
          }}
        >
          {index === 0 ? children(screen) : undefined}
        </div>
      ))
    : undefined;
