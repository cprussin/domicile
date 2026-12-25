// What each of the browser's own prompts says.

import type { PromptRequest } from "@domicile-desktop/manganese-page-requests/usePromptRequest";

import { siteNamed } from "./site-named";

type Words = {
  title: string;
  message: string;
  details: readonly string[];
  yes: string;
  no: string;
};

export const promptWords = ({
  details,
  kind,
  origin,
  pin,
  subject,
}: Pick<
  PromptRequest,
  "details" | "kind" | "origin" | "pin" | "subject"
>): Words => {
  const site = siteNamed(origin);
  switch (kind) {
    case "file-view": {
      return {
        details,
        message: "It can see it until you close all its windows.",
        no: "Don't allow",
        title: `Let ${site} see ${subject}?`,
        yes: "Allow",
      };
    }
    case "file-edit": {
      return {
        details,
        message: "It can change it until you close all its windows.",
        no: "Don't allow",
        title: `Let ${site} edit ${subject}?`,
        yes: "Allow",
      };
    }
    case "file-restricted": {
      return {
        details: [],
        message: `It holds system files, so ${site} can't open it.`,
        no: "Cancel",
        title: "Pick a different folder",
        yes: "Pick another",
      };
    }
    case "file-dangerous": {
      return {
        details,
        message: "This kind of file can harm your computer.",
        no: "Cancel",
        title: `Save ${subject} anyway?`,
        yes: "Save anyway",
      };
    }
    case "file-insecure": {
      return {
        details,
        message:
          "It came over a connection that isn't private, so someone could have changed it on the way.",
        no: "Cancel",
        title: `Save ${subject} anyway?`,
        yes: "Save anyway",
      };
    }
    case "client-certificate": {
      return {
        details: [],
        message: `${site} asks for a certificate to sign you in.`,
        no: "Cancel",
        title: "Choose a certificate",
        yes: "Sign in",
      };
    }
    case "bluetooth-pin": {
      return {
        details: [],
        message: "Enter the PIN for this device.",
        no: "Cancel",
        title: `Pair with ${subject}`,
        yes: "Pair",
      };
    }
    case "bluetooth-confirm": {
      return {
        details: [],
        message:
          pin === ""
            ? `${site} wants to pair with this device.`
            : `Check that ${subject} shows ${pin}.`,
        no: "Cancel",
        title: `Pair with ${subject}?`,
        yes: "Pair",
      };
    }
    case "extension-install": {
      return {
        details,
        message: canDo(details),
        no: "Cancel",
        title: `Add ${subject}?`,
        yes: "Add extension",
      };
    }
    case "extension-permissions": {
      return {
        details,
        message: canDo(details),
        no: "Don't allow",
        title: `${subject} wants more permissions`,
        yes: "Allow",
      };
    }
    case "extension-re-enable": {
      return {
        details,
        message: canDo(details),
        no: "Cancel",
        title: `Turn ${subject} back on?`,
        yes: "Turn on",
      };
    }
    case "resend-form": {
      return {
        details: [],
        message:
          "Loading it again sends what you entered again, which could repeat a purchase or a post.",
        no: "Cancel",
        title: "Send the form again?",
        yes: "Send again",
      };
    }
    case "unresponsive": {
      return {
        details: [],
        message: "You can wait for it, or close it.",
        no: "Wait",
        title: `${subject === "" ? site : subject} isn't responding`,
        yes: "Close page",
      };
    }
  }
};

const canDo = (details: readonly string[]): string =>
  details.length > 0 ? "It can:" : "It needs no special permissions.";
