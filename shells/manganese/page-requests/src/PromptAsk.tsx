import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { PagePromptDetails } from "@domicile-desktop/sdk-component-library/PagePromptDetails";
import { pagePromptWords } from "@domicile-desktop/sdk-component-library/page-prompt-words";
import type { RefCallback } from "react";
import { useState } from "react";

import { PageModal } from "./PageModal";
import { hostOf } from "./site-host";
import type { PromptRequest } from "./usePromptRequest";

type Props = {
  /** Gets the element to focus: the PIN field, or else the dialog. */
  ref?: RefCallback<HTMLElement> | undefined;
  request: PromptRequest;
};

/**
 * How long a new question takes no yes, as long as Chrome's own dialogs do. A
 * page can have its user double-click where the button will be: the first click
 * opens the question, and the second would answer it unread.
 */
const UNREAD_MS = 500;

/**
 * Asks a question the browser would ask with a dialog of its own, over the
 * page that asked: file access, a certificate to sign in with, Bluetooth
 * pairing, or an extension's permissions.
 *
 * A `PageModal`: Escape answers no, and yes takes its button. Takes no focus
 * itself: the caller focuses `ref`'s element as its own focus rules allow.
 */
export const PromptAsk = ({ ref, request }: Props) => {
  const [choice, setChoice] = useState(0);
  const [text, setText] = useState("");
  const [askedAt] = useState(() => Date.now());
  const words = pagePromptWords({
    ...request,
    site: hostOf(request.origin) ?? "this site",
  });
  return (
    <PageModal
      footer={
        <>
          <Button onClick={request.dismiss} variant="outline">
            {words.no}
          </Button>
          <Button type="submit" variant="accent">
            {words.yes}
          </Button>
        </>
      }
      message={words.message}
      onDismiss={request.dismiss}
      onSubmit={() => {
        // Either way, as the clock can be set back while it asks.
        if (Math.abs(Date.now() - askedAt) >= UNREAD_MS) {
          request.accept(choice, text);
        }
      }}
      ref={request.kind === "bluetooth-pin" ? undefined : ref}
      title={words.title}
    >
      <PagePromptDetails
        choice={choice}
        details={request.details}
        kind={request.kind}
        onChoiceChange={setChoice}
        onTextChange={setText}
        ref={ref}
        text={text}
      />
    </PageModal>
  );
};
