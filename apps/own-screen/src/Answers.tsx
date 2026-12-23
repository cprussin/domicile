import { Button } from "@domicile-desktop/sdk-component-library/Button";

import { grid } from "../styled-system/patterns";
import { shortened } from "./plain-text";

type Props = {
  /** Whether the user answered, which holds both buttons. */
  answered: boolean;
  no: string;
  onNo: () => void;
  /** `undefined` while there is nothing to say yes to. */
  onYes: (() => void) | undefined;
  yes: string;
};

/** A no and a yes that look alike, so neither is nudged at. */
export const Answers = ({ answered, no, onNo, onYes, yes }: Props) => (
  <div className={answersStyles}>
    <Button disabled={answered} onClick={onNo} size="lg" variant="primary">
      {shortened(no)}
    </Button>
    <Button
      disabled={answered || onYes === undefined}
      onClick={onYes}
      size="lg"
      variant="primary"
    >
      {shortened(yes)}
    </Button>
  </div>
);

const answersStyles = grid({ columns: 2, flex: 1, gap: 3 });
