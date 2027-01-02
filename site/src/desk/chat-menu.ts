import type { BarMenu } from "@domicile-desktop/showcase-kit/bar-menus";

import { DISCORD, MATRIX } from "../page/community";

/** The community's chats, as a showcase desktop shows them in its bar. */
export const chatMenu = (open: (url: string) => void): BarMenu => ({
  groups: [
    [
      { label: "Matrix", run: () => open(MATRIX) },
      { label: "Discord", run: () => open(DISCORD) },
    ],
  ],
  name: "Chat",
});
