import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { IconButton } from "@domicile-desktop/sdk-component-library/IconButton";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react/dist/ssr/ArrowUUpLeft";
import { ArrowUUpRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowUUpRight";

import { flex } from "../styled-system/patterns";
import { pagesOf } from "./documents";
import { plural } from "./plural";
import type { Arrange } from "./useArrange";

type Props = {
  arrange: Pick<Arrange, "documents" | "redo" | "undo">;
  disabled?: boolean | undefined;
  /** Leaves for the pages scanned. */
  onArrange: () => void;
};

/** The way to the pages there are, or back to the ones just removed. */
export const ScannedStrip = ({
  arrange: { documents, redo, undo },
  disabled = false,
  onArrange,
}: Props) => {
  const count = pagesOf(documents).length;
  if (count > 0) {
    return (
      <div className={stripStyles}>
        {plural(count, "page")} scanned
        <Button
          disabled={disabled}
          onClick={onArrange}
          size="sm"
          variant="outline"
        >
          Arrange and save
        </Button>
      </div>
    );
  } else {
    return (
      (undo ?? redo) !== undefined && (
        <div className={stripStyles}>
          No pages left
          <div className={stepsStyles}>
            <IconButton
              disabled={disabled || undo === undefined}
              label="Undo"
              onClick={undo}
            >
              <ArrowUUpLeftIcon size={16} />
            </IconButton>
            <IconButton
              disabled={disabled || redo === undefined}
              label="Redo"
              onClick={redo}
            >
              <ArrowUUpRightIcon size={16} />
            </IconButton>
          </div>
        </div>
      )
    );
  }
};

const stripStyles = flex({
  align: "center",
  backgroundColor: "accentTint",
  borderRadius: "xl",
  flexShrink: 0,
  fontSize: "sm",
  justify: "space-between",
  paddingBlock: 2.5,
  paddingInlineEnd: 2.5,
  paddingInlineStart: 4,
});

const stepsStyles = flex({ gap: 1 });
