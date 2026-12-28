import { CertificateIcon } from "@phosphor-icons/react/dist/ssr/Certificate";
import type { RefCallback } from "react";

import { css } from "../../styled-system/css";
import { ChoiceList, RadioRow } from "../ChoiceRow/ChoiceRow";
import { Field } from "../Field/Field";
import { Input } from "../Input/Input";
import type { PagePrompt } from "./page-prompt-words";
import "../stylesheet";

type Props = Pick<PagePrompt, "details" | "kind"> & {
  /** The entry of `details` picked, where one is. */
  choice: number;
  onChoiceChange: (choice: number) => void;
  onTextChange: (text: string) => void;
  /** Gets the PIN field, where there is one. */
  ref?: RefCallback<HTMLElement> | undefined;
  /** What the user typed, where they type. */
  text: string;
};

/**
 * What a dialog shows between its words and its answers when it asks a question
 * for the browser: a file's path, certificates to pick from, a field for a PIN
 * or an extension's permissions. Nothing for the other kinds.
 */
export const PagePromptDetails = ({
  choice,
  details,
  kind,
  onChoiceChange,
  onTextChange,
  ref,
  text,
}: Props) => {
  switch (kind) {
    case "file-view":
    case "file-edit":
    case "file-dangerous":
    case "file-insecure": {
      return details.map((path) => (
        <p className={pathStyles} key={path}>
          {path}
        </p>
      ));
    }
    case "client-certificate": {
      return (
        <ChoiceList<number>
          aria-label="Certificates"
          onValueChange={onChoiceChange}
          value={choice}
        >
          {details.map((certificate, index) => {
            const [name = "", issuer] = certificate.split("\n");
            return (
              <RadioRow
                detail={
                  issuer === undefined ? undefined : `Issued by ${issuer}`
                }
                icon={<CertificateIcon weight="duotone" />}
                // Certificates may share a name; their order is fixed.
                key={index}
                name={name}
                value={index}
              />
            );
          })}
        </ChoiceList>
      );
    }
    case "bluetooth-pin": {
      return (
        <Field label="PIN">
          <Input
            autoComplete="off"
            onValueChange={onTextChange}
            ref={ref}
            value={text}
          />
        </Field>
      );
    }
    case "extension-install":
    case "extension-permissions":
    case "extension-re-enable": {
      return (
        details.length > 0 && (
          <ul className={permissionsStyles}>
            {details.map((permission) => (
              <li key={permission}>{permission}</li>
            ))}
          </ul>
        )
      );
    }
    case "file-restricted":
    case "bluetooth-confirm":
    case "resend-form":
    case "unresponsive": {
      return undefined;
    }
  }
};

// The file's path on one line, as ExternalAppAsk shows the link it opens.
const pathStyles = css({
  color: "muted",
  fontFamily: "mono",
  fontSize: "xs",
  margin: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

// An extension may ask for any number of sites, so a long list scrolls and the
// buttons stay in reach.
const permissionsStyles = css({
  display: "flex",
  flexDirection: "column",
  fontSize: "sm",
  gap: 1,
  listStyleType: "disc",
  margin: 0,
  maxBlockSize: 80,
  overflowWrap: "anywhere",
  overflowY: "auto",
  paddingInlineStart: 5,
});
