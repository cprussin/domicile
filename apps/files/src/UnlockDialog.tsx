import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Field } from "@domicile-desktop/sdk-component-library/Field";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { ModalDialog } from "@domicile-desktop/sdk-component-library/ModalDialog";
import { useId, useState } from "react";

import { css } from "../styled-system/css";
import type { Drive, Drives } from "./drives";
import { WrongPasswordError } from "./drives";

type Props = {
  drive: Drive;
  onClose: () => void;
  /** Hears why it couldn't be opened, but for a wrong password. */
  onFailed: (error: unknown) => void;
  /** Hears the folder it is at once open. */
  onOpened: (path: string) => void;
  unlock: Drives["unlock"];
};

/**
 * Asks for the password of `drive`, again after a wrong one. It stays open
 * while the drive is unlocked, which nothing can cancel.
 */
export const UnlockDialog = ({
  drive,
  onClose,
  onFailed,
  onOpened,
  unlock,
}: Props) => {
  const form = useId();
  const [password, setPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [wrong, setWrong] = useState(false);
  const submit = () => {
    setUnlocking(true);
    unlock(drive, password).then(onOpened, (error: unknown) => {
      if (error instanceof WrongPasswordError) {
        setUnlocking(false);
        setWrong(true);
      } else {
        onFailed(error);
      }
    });
  };
  return (
    <ModalDialog
      footer={
        <>
          <Button disabled={unlocking} onClick={onClose} variant="ghost">
            Cancel
          </Button>
          <Button
            disabled={password === ""}
            form={form}
            loading={unlocking}
            type="submit"
          >
            Unlock
          </Button>
        </>
      }
      onOpenChange={(open) => {
        if (!open && !unlocking) {
          onClose();
        }
      }}
      open
      title={`Unlock ${drive.name}`}
    >
      <form
        id={form}
        onSubmit={(event) => {
          event.preventDefault();
          if (password !== "" && !unlocking) {
            submit();
          }
        }}
      >
        <Field
          hint={
            wrong && (
              <span className={wrongStyles} role="alert">
                That password didn't unlock it.
              </span>
            )
          }
          invalid={wrong}
          label="Password"
        >
          <Input
            autoComplete="off"
            autoFocus
            onValueChange={(value) => {
              setPassword(value);
              setWrong(false);
            }}
            type="password"
            value={password}
          />
        </Field>
      </form>
    </ModalDialog>
  );
};

const wrongStyles = css({ color: "danger" });
