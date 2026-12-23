import { Avatar } from "@domicile-desktop/sdk-component-library/Avatar";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import {
  ChoiceList,
  RadioRow,
} from "@domicile-desktop/sdk-component-library/ChoiceRow";
import {
  continueAs,
  identityRefusal,
  identitySharing,
  identityTitle,
  signedOutOf,
} from "@domicile-desktop/sdk-component-library/identity-words";
import type { ReactNode } from "react";
import { useState } from "react";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import { Answers } from "./Answers";
import type { SiteIdentityAnswer } from "./browser";
import { Sheet } from "./Sheet";
import type { SiteIdentity } from "./site-request";

type Props = {
  answered: boolean;
  identity: SiteIdentity;
  onAnswer: (answer: SiteIdentityAnswer) => void;
};

/** Asks how to sign in to a website with an account, one step at a time. */
export const IdentityAsks = ({ answered, identity, onAnswer }: Props) => {
  switch (identity.step) {
    case "accounts":
      return (
        <Accounts answered={answered} identity={identity} onAnswer={onAnswer} />
      );
    case "error":
      return (
        <Refused answered={answered} identity={identity} onAnswer={onAnswer} />
      );
    case "signed-out": {
      const [provider] = identity.providers;
      return (
        <Step
          actions={
            <Answers
              answered={answered}
              no="Cancel"
              onNo={() => {
                onAnswer(DISMISS);
              }}
              onYes={() => {
                onAnswer({ index: 0, kind: "sign-in-to-provider" });
              }}
              yes={`Go to ${provider.name}`}
            />
          }
          frameSite={identity.frameSite}
          message={signedOutOf(provider.name)}
          title={identityTitle(identity)}
        />
      );
    }
  }
};

/** Why Domicile asks, after "Domicile is asking". */
export const WHY_IDENTITY = "because a website wants to sign you in";

const DISMISS: SiteIdentityAnswer = { index: 0, kind: "dismiss" };

type AccountsStep = Extract<SiteIdentity, { step: "accounts" }>;

/** The accounts to sign in with. A lone one is picked. */
const Accounts = ({
  answered,
  identity,
  onAnswer,
}: Props & { identity: AccountsStep }) => {
  const { accounts, providers } = identity;
  const [picked, setPicked] = useState<number | null>(
    accounts.length === 1 ? 0 : null,
  );
  const account = picked === null ? undefined : accounts[picked];
  const from = account === undefined ? undefined : providers[account.provider];
  return (
    <Step
      actions={
        <Answers
          answered={answered}
          no="Cancel"
          onNo={() => {
            onAnswer(DISMISS);
          }}
          onYes={
            picked === null
              ? undefined
              : () => {
                  onAnswer({ index: picked, kind: "choose" });
                }
          }
          yes={account === undefined ? "Continue" : continueAs(account.name)}
        />
      }
      frameSite={identity.frameSite}
      message={
        account === undefined || from === undefined
          ? "Pick an account."
          : sharingOf(from.name, account.shared)
      }
      title={identityTitle(identity)}
    >
      <ChoiceList<number | null>
        aria-label="Accounts"
        disabled={answered}
        onValueChange={setPicked}
        value={picked}
      >
        {accounts.map(({ identifier, name, picture, provider }, index) => (
          <RadioRow
            detail={
              providers.length === 1
                ? identifier
                : `${identifier}, from ${providers[provider]?.name ?? ""}`
            }
            icon={
              <span aria-hidden className={pictureStyles}>
                <Avatar
                  name={name}
                  size="sm"
                  src={picture === "" ? undefined : picture}
                />
              </span>
            }
            // Accounts may share a name; their order is fixed.
            key={index}
            name={name}
            value={index}
          />
        ))}
      </ChoiceList>
      {providers.map(
        ({ addAccount, name }, index) =>
          addAccount && (
            <Button
              disabled={answered}
              key={name}
              onClick={() => {
                onAnswer({ index, kind: "sign-in-to-provider" });
              }}
              variant="ghost"
            >
              {providers.length === 1
                ? "Use another account"
                : `Use another ${name} account`}
            </Button>
          ),
      )}
    </Step>
  );
};

/** Says the provider refused. */
const Refused = ({
  answered,
  identity: {
    frameSite,
    hasDetails,
    providers: [provider],
    site,
  },
  onAnswer,
}: Props & { identity: Extract<SiteIdentity, { step: "error" }> }) => {
  const close = () => {
    onAnswer(DISMISS);
  };
  return (
    <Step
      actions={
        hasDetails ? (
          <Answers
            answered={answered}
            no="Close"
            onNo={close}
            onYes={() => {
              onAnswer({ index: 0, kind: "more-details" });
            }}
            yes="More details"
          />
        ) : (
          <Button
            disabled={answered}
            onClick={close}
            size="lg"
            variant="primary"
          >
            Close
          </Button>
        )
      }
      frameSite={frameSite}
      {...identityRefusal(provider.name, site)}
    />
  );
};

const Step = ({
  actions,
  children,
  frameSite,
  message,
  title,
}: {
  actions: ReactNode;
  children?: ReactNode;
  frameSite: string;
  message: string;
  title: string;
}) => (
  <Sheet actions={actions} width="narrow">
    <h1 className={headingStyles}>{title}</h1>
    <p className={messageStyles}>{message}</p>
    {frameSite !== "" && (
      <p className={messageStyles}>
        A part of the page from {frameSite} is asking.
      </p>
    )}
    {children !== undefined && <div className={choicesStyles}>{children}</div>}
  </Sheet>
);

const sharingOf = (
  provider: string,
  shared: AccountsStep["accounts"][number]["shared"],
): string =>
  shared.length === 0
    ? "Signing in shares nothing new with this site."
    : identitySharing(provider, shared);

// Never cut: a long address would hide which site it is.
const headingStyles = css({
  fontSize: "2xl",
  fontWeight: "bold",
  overflowWrap: "anywhere",
});

const messageStyles = css({
  fontSize: "md",
  marginBlockStart: 2.5,
  // Two lines, so picking an account doesn't move the list under a press.
  minBlockSize: 12,
  overflowWrap: "anywhere",
});

const choicesStyles = flex({
  direction: "column",
  gap: 2,
  marginBlockStart: 4,
});

const pictureStyles = flex({ flexShrink: 0 });
