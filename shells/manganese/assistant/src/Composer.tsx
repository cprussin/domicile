import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/ssr/Microphone";
import { useEffect, useRef } from "react";
import { css } from "../styled-system/css";
import { hstack, stack } from "../styled-system/patterns";
import type { Assisting } from "./create-assisting";
import type { DeskWindow } from "./desk-window";
import { SharedWindow } from "./SharedWindow";
import type { AssistingState } from "./state";
import { signedIn } from "./state";

type Props = {
  assisting: Assisting;
  placeholder: string;
  state: AssistingState;
  userWindow: DeskWindow | undefined;
};

/**
 * The text box, and once it has the keyboard, which window goes along, Talk
 * and Send.
 */
export const Composer = ({
  assisting,
  placeholder,
  state: { draft, service, shares, typing, window },
  userWindow,
}: Props) => {
  const input = useRef<HTMLInputElement>(null);
  const ready = signedIn(service);

  useEffect(() => {
    if (typing) {
      input.current?.focus({ preventScroll: true });
    }
  }, [typing]);

  return (
    <form
      className={formStyles}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) {
          assisting.send();
        }
      }}
    >
      <Input
        aria-label="Message"
        autoComplete="off"
        onChange={(event) => {
          assisting.draft(event.target.value);
        }}
        onFocus={() => {
          if (!typing) {
            assisting.type(userWindow);
          }
        }}
        placeholder={placeholder}
        ref={input}
        size="lg"
        value={draft}
      />
      {typing && (
        <div className={rowStyles}>
          <SharedWindow
            onShare={assisting.share}
            shares={shares}
            window={window}
          />
          <div className={buttonsStyles}>
            <Button
              beforeIcon={<MicrophoneIcon />}
              disabled={!ready}
              onClick={assisting.talk}
              variant="outline"
            >
              Talk
            </Button>
            <Button
              disabled={!ready || draft.trim() === ""}
              type="submit"
              variant="solid"
            >
              Send
            </Button>
          </div>
        </div>
      )}
    </form>
  );
};

const formStyles = stack({ gap: 3.5 });

const rowStyles = hstack({ gap: 2.5, justifyContent: "space-between" });

const buttonsStyles = css({
  display: "flex",
  flexShrink: 0,
  gap: 2,
  marginInlineStart: "auto",
});
