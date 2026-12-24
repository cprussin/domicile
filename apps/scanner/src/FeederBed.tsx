import { EmptyState } from "@domicile-desktop/sdk-component-library/EmptyState";
import { StackIcon } from "@phosphor-icons/react/dist/ssr/Stack";

import { center } from "../styled-system/patterns";

type Props = {
  /** Whether the fronts are scanned and the backs are next. */
  turning: boolean;
};

/** In the glass's place while pages come from the feeder, which has no preview. */
export const FeederBed = ({ turning }: Props) => (
  <div className={bedStyles}>
    <EmptyState
      hint={
        turning
          ? "Keep the pages in the same order. Stop keeps only the fronts."
          : "Scan takes every page. Blank ones can be left out."
      }
      icon={StackIcon}
      title={
        turning
          ? "Turn the whole stack over and put it back"
          : "Put your pages in the feeder"
      }
    />
  </div>
);

const bedStyles = center({
  backgroundColor: "fillSubtle",
  borderRadius: "xl",
  flex: "1 1 0",
  minBlockSize: 60,
});
