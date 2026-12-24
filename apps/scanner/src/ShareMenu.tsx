import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Menu } from "@domicile-desktop/sdk-component-library/Menu";

type Props = {
  /** Whether it can't, as while scanning. */
  disabled: boolean;
  /** Whether files are being made to send. */
  busy: boolean;
  onPrint: () => void;
  onEmail: () => void;
  onOpen: () => void;
  onFax: () => void;
  onCopyText: () => void;
  /** Copies the one page there is to send, if there is one. */
  onCopyPicture: (() => void) | undefined;
};

/** Where pages can go besides a file. */
export const ShareMenu = ({
  busy,
  disabled,
  onCopyPicture,
  onCopyText,
  onEmail,
  onFax,
  onOpen,
  onPrint,
}: Props) => (
  <Menu
    trigger={
      <Button disabled={disabled || busy} loading={busy} variant="ghost">
        Print or share
      </Button>
    }
  >
    <Menu.Item onClick={onPrint}>Print…</Menu.Item>
    <Menu.Item onClick={onEmail}>Email…</Menu.Item>
    <Menu.Item onClick={onOpen}>Open in its app</Menu.Item>
    <Menu.Item onClick={onFax}>Fax…</Menu.Item>
    <Menu.Separator />
    <Menu.Item onClick={onCopyText}>Copy the text</Menu.Item>
    {onCopyPicture !== undefined && (
      <Menu.Item onClick={onCopyPicture}>Copy the picture</Menu.Item>
    )}
  </Menu>
);
