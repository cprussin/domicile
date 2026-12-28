import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Field } from "@domicile-desktop/sdk-component-library/Field";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { ModalDialog } from "@domicile-desktop/sdk-component-library/ModalDialog";
import { Select } from "@domicile-desktop/sdk-component-library/Select";
import type { FormEvent } from "react";
import { useId, useRef, useState } from "react";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import type { AssistantProvider } from "./host";
import { SettingRow } from "./SettingRow";

const NAMES = {
  claude: "Claude",
  gemini: "Gemini",
  openai: "OpenAI",
  openrouter: "OpenRouter",
} as const satisfies Record<AssistantProvider, string>;

/** Every provider, in the order they are offered. */
const PROVIDERS = [
  "claude",
  "gemini",
  "openai",
  "openrouter",
] as const satisfies readonly AssistantProvider[];

type Props = {
  /** Who the user has a key for. */
  keys: readonly AssistantProvider[];
  /** Keeps a key, or forgets the one there is. */
  onSet: (provider: AssistantProvider, key: string | undefined) => void;
};

/** A row for each API key the user has, and one that adds another. */
export const AssistantKeys = ({ keys, onSet }: Props) => {
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<AssistantProvider | undefined>();
  const left = PROVIDERS.filter((provider) => !keys.includes(provider));
  return (
    <>
      {PROVIDERS.filter((provider) => keys.includes(provider)).map(
        (provider) => (
          <SettingRow
            hint="Uses your API key. You pay for each use."
            key={provider}
            title={NAMES[provider]}
          >
            <Button
              label={`Remove your ${NAMES[provider]} key`}
              onClick={() => {
                onSet(provider, undefined);
              }}
              size="sm"
              variant="dangerGhost"
            >
              Remove
            </Button>
          </SettingRow>
        ),
      )}
      {left.length > 0 && (
        <SettingRow
          hint="Claude, Gemini and others, with your own API key. You pay for each use."
          title="Other models"
        >
          <Button
            onClick={() => {
              setAdding(true);
            }}
            size="sm"
            variant="outline"
          >
            Add a key
          </Button>
          <AddKey
            left={left}
            onAdd={(provider, key) => {
              setAdding(false);
              onSet(provider, key);
            }}
            onOpenChange={setAdding}
            onPick={setPicked}
            open={adding}
            provider={left.find((one) => one === picked) ?? left[0]}
          />
        </SettingRow>
      )}
      {!keys.includes("openai") && (
        <SettingRow
          hint="Talk over each other, like a call. Sends your voice to OpenAI and needs an API key."
          title="Live voice"
        >
          <Button
            label="Set up live voice"
            onClick={() => {
              setPicked("openai");
              setAdding(true);
            }}
            size="sm"
            variant="outline"
          >
            Set up
          </Button>
        </SettingRow>
      )}
    </>
  );
};

type AddKeyProps = {
  /** Who the user has no key for. */
  left: readonly AssistantProvider[];
  onAdd: (provider: AssistantProvider, key: string) => void;
  onOpenChange: (open: boolean) => void;
  onPick: (provider: AssistantProvider | undefined) => void;
  open: boolean;
  /** The one picked, among `left`. */
  provider: AssistantProvider | undefined;
};

const AddKey = ({
  left,
  onAdd,
  onOpenChange,
  onPick,
  open,
  provider,
}: AddKeyProps) => {
  const [key, setKey] = useState("");
  const form = useId();
  const input = useRef<HTMLInputElement>(null);

  // A key typed and not added is not kept for the next time.
  const change = (opened: boolean) => {
    setKey("");
    onOpenChange(opened);
  };
  const add = (event: FormEvent) => {
    event.preventDefault();
    if (provider !== undefined && key.trim() !== "") {
      setKey("");
      onAdd(provider, key.trim());
    }
  };

  return (
    <ModalDialog
      footer={
        <>
          <ModalDialog.CloseButton variant="ghost">
            Cancel
          </ModalDialog.CloseButton>
          <Button disabled={key.trim() === ""} form={form} type="submit">
            Add
          </Button>
        </>
      }
      initialFocus={input}
      onOpenChange={change}
      open={open}
      title="Add an API key"
    >
      <form className={formStyles} id={form} onSubmit={add}>
        <p className={wordsStyles}>
          With a model to use, the assistant can do anything you can: run
          programs, change your files, and act as you on sites you’re signed in
          to. It asks before it sends, pays or deletes.
        </p>
        <Field label="From">
          <Select
            aria-label="From"
            onValueChange={(one) => {
              onPick(one ?? undefined);
            }}
            options={left.map((one) => ({ label: NAMES[one], value: one }))}
            value={provider}
          />
        </Field>
        <Field
          hint="Kept in your keyring. Whoever runs the model gets what you ask and the windows the assistant uses."
          label="API key"
        >
          <Input
            autoComplete="off"
            onChange={(event) => {
              setKey(event.target.value);
            }}
            ref={input}
            type="password"
            value={key}
          />
        </Field>
      </form>
    </ModalDialog>
  );
};

const wordsStyles = css({ fontSize: "sm", lineHeight: "relaxed", margin: 0 });

const formStyles = flex({ direction: "column", gap: 4 });
