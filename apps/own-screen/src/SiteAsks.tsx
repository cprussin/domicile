import type { WebViewPermission } from "@domicile-desktop/sdk/webview-element";
import type { Icon } from "@phosphor-icons/react";
import { BellIcon } from "@phosphor-icons/react/dist/ssr/Bell";
import { ClipboardIcon } from "@phosphor-icons/react/dist/ssr/Clipboard";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/ssr/DownloadSimple";
import { MapPinIcon } from "@phosphor-icons/react/dist/ssr/MapPin";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/ssr/Microphone";
import { MonitorIcon } from "@phosphor-icons/react/dist/ssr/Monitor";
import { MoonIcon } from "@phosphor-icons/react/dist/ssr/Moon";
import { PianoKeysIcon } from "@phosphor-icons/react/dist/ssr/PianoKeys";
import { TextAaIcon } from "@phosphor-icons/react/dist/ssr/TextAa";
import { VideoCameraIcon } from "@phosphor-icons/react/dist/ssr/VideoCamera";

import { css } from "../styled-system/css";
import { Answers } from "./Answers";
import type { SiteAnswer } from "./browser";
import { Sheet } from "./Sheet";
import type { SiteRequest } from "./site-request";

type Props = Pick<SiteRequest, "origin" | "permissions"> & {
  answered: boolean;
  onAnswer: (answer: SiteAnswer) => void;
};

/** Asks whether a website may use what it asks for. */
export const SiteAsks = ({
  answered,
  onAnswer,
  origin,
  permissions,
}: Props) => {
  const [first] = permissions;
  const { icon: FirstIcon } = WORDS[first];
  return (
    <Sheet
      actions={
        <Answers
          answered={answered}
          no="Don't allow"
          onNo={() => {
            onAnswer("deny");
          }}
          onYes={() => {
            onAnswer("allow");
          }}
          yes="Allow"
        />
      }
      note="You can change this any time in Settings, under Site permissions."
      width="narrow"
    >
      <span className={iconStyles}>
        <FirstIcon aria-hidden size={32} />
      </span>
      <h1 className={headingStyles}>
        Let {siteName(origin)} {wantOf(permissions)}?
      </h1>
      <p className={meansStyles}>{meaningOf(permissions)}</p>
    </Sheet>
  );
};

/** Why Domicile asks, after "Domicile is asking". */
export const whySite = ({
  origin,
  permissions,
}: Pick<SiteRequest, "origin" | "permissions">): string => {
  const who = isExtension(origin) ? siteName(origin) : "a website";
  return permissions.every(isSeenOrHeard)
    ? `because ${who} wants your ${LIST.format(permissions)}`
    : `because ${who} needs your OK`;
};

type Words = {
  icon: Icon;
  /** What a yes means, as a sentence. */
  means: string;
  /** What it wants, after "Let example.com". */
  want: string;
};

const WORDS: Readonly<Record<WebViewPermission, Words>> = {
  "automatic-downloads": {
    icon: DownloadSimpleIcon,
    means: "It could save files to your computer without asking for each one.",
    want: "download several files",
  },
  camera: {
    icon: VideoCameraIcon,
    means: "It could see you whenever its page is open.",
    want: "use your camera",
  },
  clipboard: {
    icon: ClipboardIcon,
    means:
      "It could read what you copy whenever its page is open, passwords included.",
    want: "see what you copied",
  },
  "idle-detection": {
    icon: MoonIcon,
    means: "It would know when you stop using your computer, or lock it.",
    want: "know when you're away",
  },
  "local-fonts": {
    icon: TextAaIcon,
    means: "It could use your fonts, and recognize your computer by them.",
    want: "see which fonts you have",
  },
  location: {
    icon: MapPinIcon,
    means: "It would know your location whenever its page is open.",
    want: "see where you are",
  },
  microphone: {
    icon: MicrophoneIcon,
    means: "It could hear you whenever its page is open.",
    want: "use your microphone",
  },
  midi: {
    icon: PianoKeysIcon,
    means: "It could play your instruments, and change how they are set up.",
    want: "use your music devices",
  },
  notifications: {
    icon: BellIcon,
    means: "Its notifications show up with your others.",
    want: "send you notifications",
  },
  "window-management": {
    icon: MonitorIcon,
    means: "It could open its windows on any screen.",
    want: "see which screens you have",
  },
};

const LIST = new Intl.ListFormat("en-US", { type: "conjunction" });

const isSeenOrHeard = (permission: WebViewPermission): boolean =>
  permission === "camera" || permission === "microphone";

/** Whether a call asks, which wants both at once. */
const isCall = (permissions: readonly WebViewPermission[]): boolean =>
  permissions.length === 2 && permissions.every(isSeenOrHeard);

const wantOf = (permissions: readonly WebViewPermission[]): string =>
  isCall(permissions)
    ? "use your camera and microphone"
    : LIST.format(permissions.map((permission) => WORDS[permission].want));

const meaningOf = (permissions: readonly WebViewPermission[]): string =>
  isCall(permissions)
    ? "It could see and hear you whenever its page is open."
    : permissions.map((permission) => WORDS[permission].means).join(" ");

const isExtension = (origin: string): boolean =>
  new URL(origin).protocol === "chrome-extension:";

/**
 * How the user knows the site: its name, or all of its address when the
 * connection does not prove the name.
 */
const siteName = (origin: string): string => {
  const { host, protocol } = new URL(origin);
  switch (protocol) {
    case "chrome-extension:":
      return "an extension";
    case "https:":
      return host;
    default:
      return `${protocol}//${host}`;
  }
};

const iconStyles = css({
  color: "accent",
  display: "flex",
  marginBlockEnd: 3.5,
});

// Never cut: a long address would hide what the site wants.
const headingStyles = css({
  fontSize: "2xl",
  fontWeight: "bold",
  overflowWrap: "anywhere",
});

const meansStyles = css({ fontSize: "md", marginBlockStart: 2.5 });
