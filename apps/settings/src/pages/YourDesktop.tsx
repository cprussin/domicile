import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";

import type { ShellTrial } from "../host";
import { SettingRow } from "../SettingRow";
import type { Trying } from "../useShellTrial";

type Props = {
  trial: ShellTrial;
  trying: Trying;
};

/**
 * The shell running now, with the way back from one the user kept. While one
 * is on trial, Domicile's own card has Keep and Back.
 */
export const YourDesktop = ({
  trial: { backTo, shell, state },
  trying: { busy, goBack },
}: Props) => (
  <RowGroup title="Your desktop">
    <SettingRow hint={HINTS[state]} title={shell}>
      {state === "kept" && (
        <Button
          disabled={busy !== undefined}
          loading={busy === "back"}
          onClick={goBack}
          size="sm"
          variant="outline"
        >
          {backTo === undefined ? "Go back" : `Back to ${backTo}`}
        </Button>
      )}
    </SettingRow>
  </RowGroup>
);

const HINTS: Record<ShellTrial["state"], string | undefined> = {
  configured: undefined,
  kept: "You tried this shell and kept it.",
  trying:
    "You're trying this shell. Keep it or go back from the card on your screen.",
};
