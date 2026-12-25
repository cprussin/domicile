import type { Screen } from "@domicile-desktop/showcase-kit/floating";
import { LockForm } from "@domicile-desktop/showcase-kit/LockForm";
import { LockSheets } from "@domicile-desktop/showcase-kit/LockSheets";

import { AlertBox } from "./AlertBox";
import { Sprite } from "./Sprite";
import { KEY } from "./sprites";

export const LockScreen = ({ screens }: { screens: readonly Screen[] }) => (
  <LockSheets screens={screens}>
    {() => (
      <AlertBox picture={<Sprite rows={KEY} scale={4} />}>
        <h2>This desktop is locked.</h2>
        <LockForm />
      </AlertBox>
    )}
  </LockSheets>
);
