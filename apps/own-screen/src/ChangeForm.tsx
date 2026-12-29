import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import type { SubmitEvent } from "react";
import { useRef, useState } from "react";

import { flex } from "../styled-system/patterns";

type Props = {
  /** Whether there is a change to take back. */
  canUndo: boolean;
  /** Whether a change is being made, which leaves only Stop. */
  changing: boolean;
  disabled: boolean;
  onChange: (text: string) => void;
  onStop: () => void;
  /** Called once the keyboard has left the field. */
  onTyped: () => void;
  onUndo: () => void;
};

/** The field for what to change in the shell being tried. */
export const ChangeForm = ({
  canUndo,
  changing,
  disabled,
  onChange,
  onStop,
  onTyped,
  onUndo,
}: Props) => {
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const wanted = text.trim();
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (wanted !== "") {
      field.current?.blur();
      setText("");
      onChange(wanted);
    }
  };
  return (
    <form className={formStyles} onSubmit={submit}>
      <Input
        aria-label="What should change?"
        disabled={disabled || changing}
        maxLength={1000}
        onBlur={onTyped}
        onChange={(event) => {
          setText(event.target.value);
        }}
        onKeyDown={({ key }) => {
          if (key === "Escape") {
            field.current?.blur();
          }
        }}
        placeholder="Type what to change"
        ref={field}
        value={text}
      />
      {changing ? (
        <Button disabled={disabled} onClick={onStop} variant="danger">
          Stop
        </Button>
      ) : (
        <>
          {canUndo && (
            <Button disabled={disabled} onClick={onUndo}>
              Undo
            </Button>
          )}
          <Button disabled={disabled || wanted === ""} type="submit">
            Change it
          </Button>
        </>
      )}
    </form>
  );
};

const formStyles = flex({
  "& > :first-child": { flexGrow: 1 },
  gap: 2.5,
  inlineSize: "full",
  whiteSpace: "nowrap",
});
