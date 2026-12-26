// Every question a page can ask, put in the one shape a shell draws.

import type { AppMessageBoxRequest } from "@domicile-desktop/manganese-browser/useAppMessageBox";
import { useAppMessageBox } from "@domicile-desktop/manganese-browser/useAppMessageBox";
import { PERMISSION_LABELS } from "@domicile-desktop/manganese-page-requests/permission-names";
import type { DeviceRequest } from "@domicile-desktop/manganese-page-requests/useDeviceRequest";
import { useDeviceRequest } from "@domicile-desktop/manganese-page-requests/useDeviceRequest";
import type { DialogRequest } from "@domicile-desktop/manganese-page-requests/useDialogRequest";
import { useDialogRequest } from "@domicile-desktop/manganese-page-requests/useDialogRequest";
import type { ExternalAppRequest } from "@domicile-desktop/manganese-page-requests/useExternalAppRequest";
import { useExternalAppRequest } from "@domicile-desktop/manganese-page-requests/useExternalAppRequest";
import type { PermissionRequest } from "@domicile-desktop/manganese-page-requests/usePermissionRequest";
import { usePermissionRequest } from "@domicile-desktop/manganese-page-requests/usePermissionRequest";
import type { PickerRequest } from "@domicile-desktop/manganese-page-requests/usePickerRequest";
import { usePickerRequest } from "@domicile-desktop/manganese-page-requests/usePickerRequest";
import type { PromptRequest } from "@domicile-desktop/manganese-page-requests/usePromptRequest";
import { usePromptRequest } from "@domicile-desktop/manganese-page-requests/usePromptRequest";
import type { SignInRequest } from "@domicile-desktop/manganese-page-requests/useSignInRequest";
import { useSignInRequest } from "@domicile-desktop/manganese-page-requests/useSignInRequest";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";

import { promptWords } from "./prompt-words";
import type { Question } from "./question";
import { Field } from "./question";
import { siteNamed } from "./site-named";

/**
 * What the page of browser window `window`, drawn in `view`, asks now, if
 * anything. A dialog comes first, since it pauses the page. `view` is `null`
 * when missing, as React's callback refs provide.
 */
export const usePageQuestion = (
  window: string,
  view: HTMLWebViewElement | null,
): Question | undefined => {
  const domicile = useDomicile();
  const box = useAppMessageBox(domicile, window);
  const dialog = useDialogRequest(view);
  const prompt = usePromptRequest(view);
  const signIn = useSignInRequest(view);
  const permission = usePermissionRequest(view);
  const device = useDeviceRequest(view);
  const app = useExternalAppRequest(view);
  const picker = usePickerRequest(view);
  if (box !== undefined) {
    return boxQuestion(box);
  } else if (dialog !== undefined) {
    return dialogQuestion(dialog);
  } else if (prompt !== undefined) {
    return promptQuestion(prompt);
  } else if (signIn !== undefined) {
    return signInQuestion(signIn);
  } else if (permission !== undefined) {
    return permissionQuestion(permission);
  } else if (device !== undefined) {
    return deviceQuestion(device);
  } else if (app === undefined) {
    return picker === undefined ? undefined : pickerQuestion(picker);
  } else {
    return appQuestion(app);
  }
};

const boxQuestion = ({ answer, box }: AppMessageBoxRequest): Question => {
  // Enter presses the first button that isn't Cancel when the app named none.
  const yes =
    box.defaultButton ??
    box.buttons.findIndex((_, button) => button !== box.cancelButton);
  const pressed = Math.max(yes, 0);
  return {
    details: [],
    dismiss: ({ checked }) => {
      answer(box.cancelButton, checked === "yes");
    },
    fields:
      box.checkbox === undefined
        ? []
        : [
            Field.Toggle({
              initial: box.checkboxChecked ? "yes" : "",
              label: box.checkbox,
              name: "checked",
            }),
          ],
    message: box.detail,
    others: box.buttons.flatMap((label, button) =>
      button === pressed
        ? []
        : [
            {
              label,
              run: ({ checked }) => {
                answer(button, checked === "yes");
              },
            },
          ],
    ),
    title: box.message,
    yes: {
      label: box.buttons[pressed] ?? "OK",
      run: ({ checked }) => {
        answer(pressed, checked === "yes");
      },
    },
  };
};

const dialogQuestion = (dialog: DialogRequest): Question => {
  const asked = {
    details: [],
    dismiss: dialog.dismiss,
    fields: [],
    message: dialog.message,
    title: `${siteNamed(dialog.origin)} says`,
  };
  const cancel = { label: "Cancel", run: dialog.dismiss };
  switch (dialog.type) {
    case "alert": {
      return {
        ...asked,
        others: [],
        yes: {
          label: "OK",
          run: () => {
            dialog.accept();
          },
        },
      };
    }
    case "confirm": {
      return {
        ...asked,
        others: [cancel],
        yes: {
          label: "OK",
          run: () => {
            dialog.accept();
          },
        },
      };
    }
    case "prompt": {
      return {
        ...asked,
        fields: [
          Field.Text({
            initial: dialog.defaultValue,
            label: "Answer",
            name: "text",
          }),
        ],
        others: [cancel],
        yes: {
          label: "OK",
          run: ({ text }) => {
            dialog.accept(text);
          },
        },
      };
    }
    case "beforeunload": {
      return {
        ...asked,
        message: "Changes you made may not be saved.",
        others: [{ label: "Stay", run: dialog.dismiss }],
        title: "Leave this page?",
        yes: {
          label: "Leave",
          run: () => {
            dialog.accept();
          },
        },
      };
    }
  }
};

const promptQuestion = (prompt: PromptRequest): Question => {
  const { details, message, no, title, yes } = promptWords(prompt);
  return {
    details,
    dismiss: prompt.dismiss,
    fields: promptFields(prompt),
    // A PIN is typed, so nothing is allowed by a stray Enter.
    grants: prompt.kind !== "bluetooth-pin",
    message,
    others: [{ label: no, run: prompt.dismiss }],
    title,
    yes: {
      label: yes,
      run: ({ choice = "0", text = "" }) => {
        prompt.accept(Number(choice), text);
      },
    },
  };
};

const promptFields = (prompt: PromptRequest): readonly Field[] => {
  switch (prompt.kind) {
    case "client-certificate": {
      return [
        Field.Choice(
          { initial: "0", label: "Certificate", name: "choice" },
          prompt.details.map((certificate, index) => ({
            label: certificate.split("\n").join(", from "),
            value: index.toString(),
          })),
        ),
      ];
    }
    case "bluetooth-pin": {
      return [Field.Text({ initial: "", label: "PIN", name: "text" })];
    }
    case "file-view":
    case "file-edit":
    case "file-restricted":
    case "file-dangerous":
    case "file-insecure":
    case "bluetooth-confirm":
    case "extension-install":
    case "extension-permissions":
    case "extension-re-enable":
    case "resend-form":
    case "unresponsive": {
      return [];
    }
  }
};

const signInQuestion = (request: SignInRequest): Question => ({
  details: [],
  dismiss: request.dismiss,
  fields: [
    Field.Text({ initial: "", label: "Username", name: "username" }),
    Field.Secret({ initial: "", label: "Password", name: "password" }),
  ],
  key: [request.url, request.realm].join("\n"),
  message: request.secure
    ? ""
    : "Your connection to this site isn't private, so others could see the password.",
  others: [{ label: "Cancel", run: request.dismiss }],
  title: request.proxy
    ? `The proxy ${siteNamed(request.url)} asks you to sign in`
    : `Sign in to ${siteNamed(request.url)}`,
  yes: {
    label: "Sign in",
    run: ({ password = "", username = "" }) => {
      request.signIn(username, password);
    },
  },
});

const permissionQuestion = (request: PermissionRequest): Question => ({
  details: request.permissions.map(
    (permission) => PERMISSION_LABELS[permission],
  ),
  dismiss: request.dismiss,
  fields: [],
  grants: true,
  message: "",
  others: [
    { label: "Not now", run: request.dismiss },
    { label: "Block", run: request.deny },
  ],
  title: `${siteNamed(request.origin)} wants to use:`,
  yes: { label: "Allow", run: request.allow },
});

const deviceQuestion = (request: DeviceRequest): Question => {
  const [first] = request.devices ?? [];
  return {
    details: [],
    dismiss: request.cancel,
    fields:
      first === undefined
        ? []
        : [
            Field.Choice(
              { initial: first.id.toString(), label: "Device", name: "device" },
              (request.devices ?? []).map(({ id, name }) => ({
                label: name,
                value: id.toString(),
              })),
            ),
          ],
    grants: true,
    message: deviceMessage(request.devices),
    others: [{ label: "Cancel", run: request.cancel }],
    title: request.title,
    yes: {
      label: "Connect",
      run: ({ device }) => {
        if (device === undefined) {
          request.cancel();
        } else {
          request.choose(Number(device));
        }
      },
    },
  };
};

const deviceMessage = (devices: DeviceRequest["devices"]): string => {
  if (devices === undefined) {
    return "Looking for devices…";
  } else {
    return devices.length === 0
      ? "None found yet. Plug in or turn on the device, and it shows up here."
      : "";
  }
};

const appQuestion = (request: ExternalAppRequest): Question => ({
  details: [request.url],
  dismiss: request.dismiss,
  fields: request.mayRemember
    ? [
        Field.Toggle({
          initial: "",
          label: "Always open these links",
          name: "remember",
        }),
      ]
    : [],
  grants: true,
  message: "",
  others: [{ label: "Cancel", run: request.dismiss }],
  title: `${siteNamed(request.origin)} wants to open an app`,
  yes: {
    label: "Open",
    run: ({ remember }) => {
      request.open(remember === "yes");
    },
  },
});

const pickerQuestion = (request: PickerRequest): Question => ({
  details: [],
  dismiss: request.cancel,
  fields: [pickerField(request)],
  message: "",
  others: [{ label: "Cancel", run: request.cancel }],
  title: request.kind === "list" ? "Pick a suggestion" : "Pick a value",
  yes: {
    label: "Pick",
    run: ({ value = request.value }) => {
      request.choose(value);
    },
  },
});

const pickerField = ({
  kind,
  max,
  min,
  options,
  step,
  value,
}: PickerRequest): Field => {
  const named = { initial: value, label: "Value", name: "value" };
  return kind === "list"
    ? Field.Choice(
        named,
        options.map((option) => ({
          label: option.label === "" ? option.value : option.label,
          value: option.value,
        })),
      )
    : Field.Picker(named, { max, min, step, type: kind });
};
