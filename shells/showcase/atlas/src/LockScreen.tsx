import type { Screen } from "@domicile-desktop/showcase-kit/floating";
import { LockForm } from "@domicile-desktop/showcase-kit/LockForm";
import { LockSheets } from "@domicile-desktop/showcase-kit/LockSheets";

export const LockScreen = ({ screens }: { screens: readonly Screen[] }) => (
  <LockSheets screens={screens}>
    {() => (
      <div className="gate">
        <h2>The gate is closed</h2>
        <LockForm />
      </div>
    )}
  </LockSheets>
);
