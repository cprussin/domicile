import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { BoundingBoxIcon } from "@phosphor-icons/react/dist/ssr/BoundingBox";

/**
 * Hands a source picker over to a `RegionPicker`. It goes under the list, as
 * one more thing to pick.
 */
export const SelectOnScreenButton = ({ onClick }: { onClick: () => void }) => (
  <Button beforeIcon={<BoundingBoxIcon />} onClick={onClick} variant="outline">
    Select on screen
  </Button>
);
