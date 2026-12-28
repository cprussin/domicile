import type { WebViewPromptKind } from "@domicile-desktop/sdk/webview-element";

/**
 * A question the browser would ask with a dialog of its own, as
 * `WEBVIEW_PROMPT_KINDS` has it.
 */
export type PagePrompt = {
  /** A file's full path, the certificates, or an extension's permissions. */
  details: readonly string[];
  kind: WebViewPromptKind;
  /** The PIN a Bluetooth device shows, or `""`. */
  pin: string;
  /** Who asks: a site's host, or a phrase such as "this site". */
  site: string;
  /** A file's, device's or extension's name; `""` for the others. */
  subject: string;
};

export type PagePromptWords = {
  message: string;
  no: string;
  title: string;
  yes: string;
};

/** The title, text and answers of a dialog that asks `request`. */
export const pagePromptWords = (request: PagePrompt): PagePromptWords => {
  const { site, subject } = request;
  switch (request.kind) {
    case "file-view": {
      return {
        message: `${startOf(site)} will be able to see it until you close all its windows.`,
        no: "Don't allow",
        title: `Let ${site} view ${subject}?`,
        yes: "Allow",
      };
    }
    case "file-edit": {
      return {
        message: `${startOf(site)} will be able to save changes to it until you close all its windows.`,
        no: "Don't allow",
        title: `Let ${site} edit ${subject}?`,
        yes: "Allow",
      };
    }
    case "file-restricted": {
      return {
        message: `It holds system files, so ${site} can't open it.`,
        no: "Cancel",
        title: "Pick a different folder",
        yes: "Pick another",
      };
    }
    case "file-dangerous": {
      return {
        message: "This kind of file can harm your computer.",
        no: "Cancel",
        title: `Save ${subject} anyway?`,
        yes: "Save anyway",
      };
    }
    case "file-insecure": {
      return {
        message:
          "It came over a connection that isn't private, so someone could have changed it on the way.",
        no: "Cancel",
        title: `Save ${subject} anyway?`,
        yes: "Save anyway",
      };
    }
    case "client-certificate": {
      return {
        message: `${startOf(site)} asks for a certificate to sign you in.`,
        no: "Cancel",
        title: "Choose a certificate",
        yes: "Sign in",
      };
    }
    case "bluetooth-pin": {
      return {
        message: "Enter the PIN for this device.",
        no: "Cancel",
        title: `Pair with ${subject}`,
        yes: "Pair",
      };
    }
    case "bluetooth-confirm": {
      return {
        message:
          request.pin === ""
            ? `${site} wants to pair with this device.`
            : `Check that ${subject} shows ${request.pin}.`,
        no: "Cancel",
        title: `Pair with ${subject}?`,
        yes: "Pair",
      };
    }
    case "extension-install": {
      return {
        message: permissionsLead(request),
        no: "Cancel",
        title: `Add ${subject}?`,
        yes: "Add extension",
      };
    }
    case "extension-permissions": {
      return {
        message:
          request.details.length > 0
            ? "It's asking to:"
            : "It's asking for more access.",
        no: "Don't allow",
        title: `${subject} wants more permissions`,
        yes: "Allow",
      };
    }
    case "extension-re-enable": {
      return {
        message: permissionsLead(request),
        no: "Cancel",
        title: `Turn ${subject} back on?`,
        yes: "Turn on",
      };
    }
    case "resend-form": {
      return {
        message:
          "Reloading sends what you entered on this page again, which could repeat something like a purchase or a post.",
        no: "Cancel",
        title: "Send the form again?",
        yes: "Send again",
      };
    }
    case "unresponsive": {
      return {
        message: `${subject === "" ? startOf(site) : subject} isn't responding. You can wait for it, or close it and reload later.`,
        no: "Wait",
        title: "This page isn't responding",
        yes: "Close page",
      };
    }
  }
};

const permissionsLead = (request: PagePrompt): string =>
  request.details.length > 0 ? "It can:" : "It needs no special permissions.";

/** `site` as a sentence starts. A host keeps its case. */
const startOf = (site: string): string =>
  site.includes(" ") ? `${site.charAt(0).toUpperCase()}${site.slice(1)}` : site;
