// The dialog that changes what an agent reaches, with full control picked and
// windows open to pick from.

import { AgentDialog } from "@domicile-desktop/manganese-portal-dialog-agent";

const WINDOWS = ["Notes", "Pull requests", "Inbox", "Calendar"].map(
  (title) => ({ app: undefined, browser: true, id: title, title }),
);

export const AgentDialogScene = () => (
  <AgentDialog
    answer={() => undefined}
    apps={() => {
      throw new Error("a browser window names no application");
    }}
    body={{
      agent: "Claude Code",
      current: { kind: "desk" },
      pass: undefined,
      remembered: true,
      windows: WINDOWS,
    }}
    presence={{ onOpenChangeComplete: () => undefined, open: true }}
    screen={undefined}
  />
);
