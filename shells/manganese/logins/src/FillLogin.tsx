import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import type { WebViewLogin } from "@domicile-desktop/sdk/webview-element";

import { LoginPanel } from "./LoginPanel";
import { QuietLogin } from "./QuietLogin";
import type { Asking } from "./useLogins";
import { AskStage } from "./useLogins";

type Props = {
  /** The app whose login is asked for, or `undefined` for none. */
  asking: Asking | undefined;
  domicile: Pick<Domicile, "extensions" | "keyboard">;
  onCancel: () => void;
  onLogin: (login: WebViewLogin) => void;
  /** The password manager left the choice to the user. */
  onLeftToUser: () => void;
  /** The browser profile whose password manager fills it. */
  profile: string | undefined;
  /** The monitor to show on: the one with the keyboard. */
  screen: string;
};

/**
 * Asks the user's password manager for an app's login: unseen first when it
 * can fill one match alone, else in a panel.
 */
export const FillLogin = ({
  asking,
  domicile,
  onCancel,
  onLeftToUser,
  onLogin,
  profile,
  screen,
}: Props) => {
  switch (asking?.stage) {
    case undefined:
      return undefined;
    case AskStage.Quiet:
      return (
        <QuietLogin
          extensions={domicile.extensions}
          login={asking.login}
          manager={asking.manager}
          name={asking.app.name}
          onLeftToUser={onLeftToUser}
          onLogin={onLogin}
          profile={profile}
        />
      );
    case AskStage.Panel:
      return (
        <LoginPanel
          app={asking.app}
          keyboard={domicile.keyboard}
          login={asking.login}
          onCancel={onCancel}
          onLogin={onLogin}
          profile={profile}
          screen={screen}
        />
      );
  }
};
