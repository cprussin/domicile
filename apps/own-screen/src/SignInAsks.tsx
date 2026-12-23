import { Field } from "@domicile-desktop/sdk-component-library/Field";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { useId, useState } from "react";

import { css } from "../styled-system/css";
import { stack } from "../styled-system/patterns";
import { Answers } from "./Answers";
import type { SiteSignInAnswer } from "./browser";
import { Sheet } from "./Sheet";
import { siteName } from "./site-name";
import type { SiteSignIn } from "./site-request";

type Props = {
  answered: boolean;
  onAnswer: (answer: SiteSignInAnswer) => void;
  origin: string;
  signIn: SiteSignIn;
};

/**
 * Asks for the name and password a website or a proxy wants. What the server
 * says it is for is not shown, as in Chrome: the server could write anything.
 */
export const SignInAsks = ({ answered, onAnswer, origin, signIn }: Props) => {
  const titleId = useId();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const accept = () => {
    onAnswer({ kind: "allow", password, username });
  };
  return (
    // Enter in a field signs in.
    <form
      aria-labelledby={titleId}
      className={formStyles}
      onSubmit={(event) => {
        event.preventDefault();
        if (!answered) {
          accept();
        }
      }}
    >
      <Sheet
        actions={
          <Answers
            answered={answered}
            no="Cancel"
            onNo={() => {
              onAnswer({ kind: "deny" });
            }}
            onYes={accept}
            yes="Sign in"
          />
        }
        width="narrow"
      >
        <h1 className={headingStyles} id={titleId}>
          {signIn.proxy
            ? "Sign in to your network's proxy"
            : `Sign in to ${siteName(origin)}`}
        </h1>
        <p className={meansStyles}>
          {signIn.proxy
            ? `The proxy at ${siteName(origin)} needs a username and password.`
            : "It needs a username and password."}
        </p>
        {!signIn.secure && (
          <p className={warningStyles}>
            Others on your network could read what you type here.
          </p>
        )}
        <div className={fieldsStyles}>
          <Field label="Username">
            <Input
              autoComplete="off"
              onValueChange={setUsername}
              ref={takeKeyboard}
              value={username}
            />
          </Field>
          <Field label="Password">
            <Input
              autoComplete="off"
              onValueChange={setPassword}
              type="password"
              value={password}
            />
          </Field>
        </div>
        {/* Enter submits a form of several fields only with a submit button. */}
        <button disabled={answered} hidden type="submit" />
      </Sheet>
    </form>
  );
};

/** Why Domicile asks, after "Domicile is asking". */
export const whySignIn = ({ proxy }: SiteSignIn): string =>
  `because ${proxy ? "your network" : "a website"} wants a password`;

const takeKeyboard = (field: HTMLElement | null) => {
  field?.focus();
};

const formStyles = css({
  display: "flex",
  inlineSize: "full",
  justifyContent: "center",
  maxBlockSize: "full",
  minBlockSize: 0,
});

// Never cut: the end of a long address says whose it is.
const headingStyles = css({
  fontSize: "2xl",
  fontWeight: "bold",
  overflowWrap: "anywhere",
});

const meansStyles = css({
  fontSize: "md",
  marginBlockStart: 2.5,
  overflowWrap: "anywhere",
});

const warningStyles = css({
  color: "warning",
  fontSize: "md",
  marginBlockStart: 2.5,
});

const fieldsStyles = stack({ gap: 3.5, marginBlock: 4.5 });
