import { EmptyState } from "@domicile-desktop/sdk-component-library/EmptyState";
import { StackIcon } from "@phosphor-icons/react/dist/ssr/Stack";

import { center } from "../styled-system/patterns";

/** In the glass's place while pages come from the feeder, which has no preview. */
export const FeederBed = () => (
  <div className={bedStyles}>
    <EmptyState
      hint="Scan takes every page. Blank ones can be left out."
      icon={StackIcon}
      title="Put your pages in the feeder"
    />
  </div>
);

const bedStyles = center({
  backgroundColor: "fillSubtle",
  borderRadius: "xl",
  flex: "1 1 0",
  minBlockSize: 60,
});
