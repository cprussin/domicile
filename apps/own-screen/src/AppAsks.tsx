import { Button } from "@domicile-desktop/sdk-component-library/Button";

import { css } from "../styled-system/css";
import { grid } from "../styled-system/patterns";
import type { AppAnswer, AppRequest, Devices } from "./app-request";
import { Sheet } from "./Sheet";

type Props = {
  answered: boolean;
  onAnswer: (answer: AppAnswer) => void;
  request: AppRequest;
};

/** Asks a yes or a no for an application. */
export const AppAsks = ({ answered, onAnswer, request }: Props) => {
  const { allow, allowed, deny, items, means, says, title } = wordsFor(request);
  return (
    <Sheet
      actions={
        <div className={answersStyles}>
          <Button
            disabled={answered}
            onClick={() => {
              onAnswer({ kind: "canceled" });
            }}
            size="lg"
            variant="primary"
          >
            {deny ?? "Don't allow"}
          </Button>
          <Button
            disabled={answered}
            onClick={() => {
              onAnswer(allowed);
            }}
            size="lg"
            variant="primary"
          >
            {allow ?? "Allow"}
          </Button>
        </div>
      }
      width="narrow"
    >
      <h1 className={headingStyles}>{title}</h1>
      {means !== undefined && <p className={meansStyles}>{means}</p>}
      {items !== undefined && (
        <ul className={itemsStyles}>
          {items.map((item, index) => (
            // Two of the same device have the same name, and the list never
            // changes.
            <li key={index}>{item}</li>
          ))}
        </ul>
      )}
      {says !== undefined && (
        <p className={saysStyles}>In its own words: “{says}”</p>
      )}
    </Sheet>
  );
};

type Words = {
  /** The button that says yes. "Allow" when absent. */
  allow?: string | undefined;
  /** What the application gets for a yes. */
  allowed: AppAnswer;
  /** The button that says no. "Don't allow" when absent. */
  deny?: string | undefined;
  items?: readonly string[];
  means?: string | undefined;
  /** The application's own words. */
  says?: string | undefined;
  title: string;
};

const wordsFor = ({ asker, request }: AppRequest): Words => {
  switch (request.kind) {
    case "access":
      return {
        allow: request.body.grant_label,
        allowed: { kind: "access" },
        deny: request.body.deny_label,
        // The subtitle mostly restates the title.
        means: request.body.body ?? request.body.subtitle,
        title: request.body.title,
      };
    case "account":
      return {
        allow: "Share",
        allowed: { kind: "access" },
        deny: "Don't share",
        means:
          request.body.image === undefined
            ? `It would see “${request.body.name}”.`
            : `It would see “${request.body.name}” and your picture.`,
        says: request.body.reason,
        title:
          request.body.image === undefined
            ? `Share your name with ${asker}?`
            : `Share your name and picture with ${asker}?`,
      };
    case "input_capture":
      return {
        allowed: { kind: "input_capture" },
        means: `When your pointer leaves the screen, ${asker} takes over, for example to control another computer.`,
        title: `Let ${asker} take your ${deviceNames(request.body.devices)}?`,
      };
    case "remote_desktop":
      return {
        allowed: {
          clipboard: request.body.clipboard,
          devices: request.body.devices,
          kind: "remote_desktop",
        },
        means: `It could use your ${deviceNames(request.body.devices)} as you do${
          request.body.clipboard ? ", and see and change what you copy" : ""
        }.`,
        title: `Let ${asker} control your computer?`,
      };
    case "usb":
      return {
        allowed: { kind: "access" },
        items: request.body.devices.map(
          ({ product, vendor }) =>
            [vendor, product].filter((part) => part !== undefined).join(" ") ||
            "A device with no name",
        ),
        title: `Let ${asker} use ${
          request.body.devices.length === 1
            ? "this USB device"
            : "these USB devices"
        }?`,
      };
    case "wallpaper":
      return {
        allow: "Change it",
        allowed: { kind: "access" },
        deny: "Keep mine",
        title: `Let ${asker} change ${WALLPAPERS[request.body.set_on]}?`,
      };
  }
};

const WALLPAPERS = {
  background: "your wallpaper",
  both: "your wallpaper and lock screen picture",
  lockscreen: "your lock screen picture",
} as const;

const LIST = new Intl.ListFormat("en-US", { type: "conjunction" });

const deviceNames = ({ keyboard, pointer, touchscreen }: Devices): string =>
  LIST.format([
    ...(keyboard ? ["keyboard"] : []),
    ...(pointer ? ["mouse"] : []),
    ...(touchscreen ? ["touchscreen"] : []),
  ]);

const answersStyles = grid({ columns: 2, flex: 1, gap: 3 });

const headingStyles = css({
  fontSize: "2xl",
  fontWeight: "bold",
  lineClamp: 3,
  overflowWrap: "anywhere",
});

const meansStyles = css({
  fontSize: "md",
  lineClamp: 6,
  marginBlockStart: 2.5,
  overflowWrap: "anywhere",
});

const itemsStyles = css({
  display: "grid",
  fontSize: "md",
  gap: 1,
  marginBlockStart: 2.5,
  overflowWrap: "anywhere",
});

// The application writes this, so it can be any length.
const saysStyles = css({
  color: "muted",
  fontSize: "sm",
  lineClamp: 4,
  marginBlockStart: 2.5,
  overflowWrap: "anywhere",
});
