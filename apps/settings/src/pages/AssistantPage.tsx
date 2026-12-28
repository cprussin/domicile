import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";
import type { ReactNode } from "react";

import { AssistantKeys } from "../AssistantKeys";
import type { Report } from "../config-editor";
import type { AssistantAccount, SettingsHost } from "../host";
import { Notice } from "../Notice";
import { Page } from "../Page";
import { SettingRow } from "../SettingRow";
import { useAssistant } from "../useAssistant";

type Props = {
  title: string;
  host: SettingsHost;
  report: Report;
  /** The cards of the shell's options for it. */
  shellOptions: ReactNode;
  /** Why the options cannot change. */
  readOnly: string | undefined;
};

/** What the assistant thinks with, and its options in the shell. */
export const AssistantPage = ({
  host,
  readOnly,
  report,
  shellOptions,
  title,
}: Props) => {
  const { failure, read, setKey, signOut } = useAssistant(host, report);
  return (
    <Page readOnly={readOnly} title={title}>
      {failure !== undefined && (
        <Notice tone="danger">
          Couldn't reach the assistant:{" "}
          {failure instanceof Error ? failure.message : String(failure)}
        </Notice>
      )}
      {read !== undefined && (
        <RowGroup>
          <SettingRow hint={accountHint(read.value?.account)} title="ChatGPT">
            {read.value?.account.kind === "signed-in" && (
              <Button
                label="Sign out of ChatGPT"
                onClick={signOut}
                size="sm"
                variant="outline"
              >
                Sign out
              </Button>
            )}
          </SettingRow>
          {read.value !== undefined && (
            <AssistantKeys keys={read.value.keys} onSet={setKey} />
          )}
        </RowGroup>
      )}
      {shellOptions}
    </Page>
  );
};

/** What the account row says. */
const accountHint = (account: AssistantAccount | undefined): string => {
  switch (account?.kind) {
    case undefined:
      return "The assistant isn't installed on this desktop.";
    case "unknown":
      return "Looking for your sign-in…";
    case "signed-out":
      return "Not signed in. Open the assistant to sign in.";
    case "signing-in":
      return "Finish signing in on ChatGPT's page.";
    case "signed-in":
      return account.email === undefined
        ? "Signed in. Uses your ChatGPT plan."
        : `Signed in as ${account.email}. Uses your ChatGPT plan.`;
  }
};
