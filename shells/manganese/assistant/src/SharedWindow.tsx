import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { AppWindowIcon } from "@phosphor-icons/react/dist/ssr/AppWindow";
import { css } from "../styled-system/css";
import { hstack } from "../styled-system/patterns";
import type { DeskWindow } from "./desk-window";

type Props = {
  onShare: (shares: boolean) => void;
  shares: boolean;
  /** The window the user was in, if any that can be shared. */
  window: DeskWindow | undefined;
};

/** Says which window the assistant sees, with a button to say no. */
export const SharedWindow = ({ onShare, shares, window }: Props) =>
  window === undefined ? undefined : (
    <div className={sharedStyles} data-shared={shares ? "" : undefined}>
      <span aria-hidden className={iconStyles}>
        <AppWindowIcon size={16} />
      </span>
      <span className={titleStyles}>
        {`${shares ? "Can see" : "Can’t see"}: ${window.title}`}
      </span>
      <span className={buttonStyles}>
        <Button
          onClick={() => {
            onShare(!shares);
          }}
          size="sm"
          variant="ghost"
        >
          {shares ? "Don’t share" : "Share"}
        </Button>
      </span>
    </div>
  );

const sharedStyles = hstack({
  "&[data-shared]": { color: "foreground" },
  backgroundColor: "fillSubtle",
  borderRadius: "lg",
  color: "textSoft",
  gap: 2,
  minInlineSize: 0,
  paddingBlock: 1,
  paddingInlineEnd: 1,
  paddingInlineStart: 3,
});

const iconStyles = css({ display: "flex", flexShrink: 0 });

const buttonStyles = css({ flexShrink: 0, whiteSpace: "nowrap" });

const titleStyles = css({
  minInlineSize: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});
