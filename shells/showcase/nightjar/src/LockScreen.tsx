import type { Screen } from "@domicile-desktop/showcase-kit/floating";
import { LockForm } from "@domicile-desktop/showcase-kit/LockForm";
import { LockSheets } from "@domicile-desktop/showcase-kit/LockSheets";

import { floatingIn, pixelsOf, roomOn } from "./cells";
import { Pane } from "./Pane";

export const LockScreen = ({ screens }: { screens: readonly Screen[] }) => (
  <LockSheets screens={screens}>
    {(first) => (
      <Pane
        active
        box={pixelsOf(floatingIn({ height: 60, width: 450 }, roomOn(first)), {
          ...first,
          x: 0,
          y: 0,
        })}
        title="locked"
      >
        <LockForm />
      </Pane>
    )}
  </LockSheets>
);
