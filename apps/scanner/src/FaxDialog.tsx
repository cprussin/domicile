import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Field } from "@domicile-desktop/sdk-component-library/Field";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { ModalDialog } from "@domicile-desktop/sdk-component-library/ModalDialog";
import { useState } from "react";

import { grid } from "../styled-system/patterns";
import type { Fax } from "./useSharing";

type Props = {
  /** The command used last. */
  command: string;
  open: boolean;
  onClose: () => void;
  onSend: (fax: Fax) => void;
};

/** Asks who to fax, and with what: Domicile has no fax of its own. */
export const FaxDialog = ({ command, onClose, onSend, open }: Props) => {
  const [number, setNumber] = useState("");
  const [program, setProgram] = useState(command);
  return (
    <ModalDialog
      footer={
        <>
          <ModalDialog.CloseButton variant="ghost">
            Cancel
          </ModalDialog.CloseButton>
          <Button
            disabled={number.trim() === "" || program.trim() === ""}
            onClick={() => {
              onSend({ command: program.trim(), number: number.trim() });
            }}
            variant="accent"
          >
            Send fax
          </Button>
        </>
      }
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose();
        }
      }}
      open={open}
      title="Send a fax"
    >
      <div className={fieldsStyles}>
        <Field label="Fax number">
          <Input
            onValueChange={setNumber}
            placeholder="+1 555 010 0199"
            type="tel"
            value={number}
          />
        </Field>
        <Field
          hint="A fax program on this computer. The pages' path is added at the end."
          label="Send with"
        >
          <Input onValueChange={setProgram} value={program} />
        </Field>
      </div>
    </ModalDialog>
  );
};

const fieldsStyles = grid({ gap: 4 });
