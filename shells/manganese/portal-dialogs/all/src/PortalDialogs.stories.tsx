import { Err, Ok } from "@cprussin/option-result";
import type { DialogDesktop } from "@domicile-desktop/manganese-portal-dialog/portal-dialog-props";
import { ShownWindow } from "@domicile-desktop/manganese-portal-dialog/shown-windows";
import type { BrowserWindow } from "@domicile-desktop/sdk/desktop/browser";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import {
  FakeDesktop,
  fakeBrowserWindow,
} from "@domicile-desktop/sdk/fake-desktop";
import type {
  Capturing as CapturingSession,
  FrozenDesk,
  PortalRequestBase,
  Printer,
} from "@domicile-desktop/sdk/portal";
import {
  Captured,
  Capturing as CapturingSessions,
  CastSource,
  ColorMode,
  FileChooserMode,
  LauncherType,
  Orientation,
  PortalRequest,
  PrintPreview,
  PrintQuality,
  SHELL_APP_ID,
  Sides,
  WallpaperTarget,
} from "@domicile-desktop/sdk/portal";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import type { FakeDesktop as DialogsFakeDesktop } from "@domicile-desktop/system-apps/fake-desktop";
import {
  fakeDesktop,
  installedApp,
} from "@domicile-desktop/system-apps/fake-desktop";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { PortalDialogsDesktop } from "./PortalDialogs";
import { PortalDialogs } from "./PortalDialogs";

/** `fake` with captures that never draw, for dialogs that preview nothing. */
const dialogDesktop = (
  fake: DialogsFakeDesktop,
): Omit<DialogDesktop, "portals"> => ({
  ...fake,
  capture: {
    preview: () =>
      new Promise(() => {
        /* never drawn */
      }),
  },
});

/** The desktop {@link pushing} hands out, to answer more of its calls. */
const pushingFake = (
  requests: readonly PortalRequest[],
  capturing: readonly CapturingSession[] = [],
  browserWindows?: readonly BrowserWindow[],
): FakeDesktop => {
  const fake = new FakeDesktop();
  fake.answer("portals.answer", (id, answer) => {
    // biome-ignore lint/suspicious/noConsole: the story shows its answers in the console
    console.info("answered", id, answer);
  });
  fake.set({
    browser: { windows: browserWindows },
    portals: { capturing, requests },
  });
  return fake;
};

/**
 * A desktop where applications ask `requests` and hold `capturing`, with
 * `browserWindows` open. Answers go to the console; nothing goes away,
 * since no compositor takes it away.
 */
const pushing = (...asked: Parameters<typeof pushingFake>): Domicile =>
  pushingFake(...asked).domicile;

/** What every request `id` from `appId` carries. */
const from = (appId: string, id: number): PortalRequestBase => ({
  appId,
  id,
  parentAppId: undefined,
});

/** `domicile` reading its files and drawing its previews through `dialogs`. */
const reading = (
  domicile: Domicile,
  dialogs: () => Omit<DialogDesktop, "portals">,
): PortalDialogsDesktop => ({
  ...domicile,
  ...dialogs(),
});

const access = PortalRequest.Access(from("org.example.Camera", 1), {
  body: "It can see you until it closes.",
  denyLabel: undefined,
  destructive: false,
  grantLabel: undefined,
  subtitle: "Camera wants to use your webcam",
  title: "Allow the camera?",
});

const appChooser = PortalRequest.AppChooser(from("org.example.Mail", 2), {
  choices: ["org.gnome.Evince", "firefox", "org.example.Unknown"],
  contentType: "application/pdf",
  filename: "invoice.pdf",
  lastChoice: undefined,
  uri: undefined,
});

const account = PortalRequest.Account(from("org.example.Mail", 8), {
  image: undefined,
  name: "Ada Lovelace",
  reason: "Mail signs your messages with your name.",
});

const wallpaper = PortalRequest.Wallpaper(from("org.example.Photos", 3), {
  path: "/home/u/Pictures/dusk.png",
  setOn: WallpaperTarget.Both,
});

/** A small dusk gradient, standing in for a photograph. */
const DUSK_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAACAAAAASCAIAAAC1qksFAAAA3ElEQVR42mOQlCyQlc5Vks1WV8jUUUozUEkxVU+y0oy314l10Yv2MIjwNQ4LMg0JtwiMsfJPsPFNtffKcvTId3ErcXOu8HCs9bZv8rVpD7DqCbKYEGI6Ndx4VqTh/Bi9xXE6KxK01iarM9DU9E2pqgw0NX17hjIDTU3fnaXAQFPTD+TIMdDU9KP5Mgw0Nf1UoSQDTU0/XyLOQFPTL5eJMtDU9BsVQgw0Nf1utQADTU1/VMvHQFPTnzdwM9DU9NdNnAw0Nf1DCzsDTU3/2s7CQFPTf3UyMdDU9P89DACWx2/KpRK5igAAAABJRU5ErkJggg==";

/** A desktop holding the picture `wallpaper` names. */
const withPicture = () =>
  dialogDesktop(
    fakeDesktop({
      "/home/u/Pictures/dusk.png": Uint8Array.from(atob(DUSK_PNG), (c) =>
        c.charCodeAt(0),
      ),
    }),
  );

const launcher = PortalRequest.DynamicLauncher(from("org.example.Browser", 8), {
  editableName: true,
  // A blue square.
  icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxIDEiPjxyZWN0IHdpZHRoPSIxIiBoZWlnaHQ9IjEiIGZpbGw9IiMyNTYzZWIiLz48L3N2Zz4=",
  launcherType: LauncherType.Webapp,
  name: "Mail",
  target: "https://mail.example.com",
});

const usb = PortalRequest.Usb(from("org.example.Keys", 9), {
  devices: [
    {
      id: "dev-1",
      product: "YubiKey 5",
      vendor: "Yubico.com",
      writable: true,
    },
    { id: "dev-2", product: undefined, vendor: undefined, writable: false },
  ],
});

const officePrinter: Printer = {
  colorModes: [ColorMode.Color, ColorMode.Monochrome],
  copiesMax: 99,
  description: "Office laser",
  initial: {
    colorMode: ColorMode.Color,
    copies: 1,
    media: "iso_a4_210x297mm",
    orientation: Orientation.Portrait,
    pages: [],
    quality: undefined,
    sides: Sides.OneSided,
  },
  media: [
    { label: "A4 (210 × 297 mm)", name: "iso_a4_210x297mm" },
    { label: "Letter (8.5 × 11 in)", name: "na_letter_8.5x11in" },
  ],
  name: "office",
  orientations: [Orientation.Portrait, Orientation.Landscape],
  pageRanges: true,
  qualities: [PrintQuality.Draft, PrintQuality.Normal, PrintQuality.High],
  sides: [Sides.OneSided, Sides.TwoSidedLongEdge, Sides.TwoSidedShortEdge],
};

const pdfPrinter: Printer = {
  colorModes: [],
  copiesMax: 1,
  description: "Save to PDF",
  initial: {
    colorMode: undefined,
    copies: 1,
    media: "na_letter_8.5x11in",
    orientation: Orientation.Portrait,
    pages: [],
    quality: undefined,
    sides: undefined,
  },
  media: [
    { label: "Letter (8.5 × 11 in)", name: "na_letter_8.5x11in" },
    { label: "A4 (210 × 297 mm)", name: "iso_a4_210x297mm" },
  ],
  name: "pdf",
  orientations: [Orientation.Portrait, Orientation.Landscape],
  pageRanges: true,
  qualities: [],
  sides: [],
};

const print = (printers: readonly Printer[], preview?: PrintPreview) =>
  PortalRequest.Print(from("org.example.Editor", 9), {
    acceptLabel: undefined,
    home: "/home/u",
    pdf: pdfPrinter,
    preview,
    printer: "office",
    printers,
    title: "Quarterly report",
  });

/**
 * Prints a document of `pages` pages, shown as `preview` says, or one that
 * cannot be drawn.
 */
const printing = (
  preview: PrintPreview,
  pages: number | undefined,
): Domicile => {
  const fake = pushingFake([print([officePrinter], preview)]);
  fake.answer("portals.drawPrint", (_dialog, { orientation }) =>
    Promise.resolve(
      pages === undefined
        ? Err({ kind: SystemErrorKind.Other, message: "no pages" })
        : Ok({
            document: 1,
            pages: Array.from({ length: pages }, () =>
              orientation === Orientation.Landscape
                ? { height: 1240, width: 1754 }
                : { height: 1754, width: 1240 },
            ),
          }),
    ),
  );
  fake.answer("portals.printPage", (_dialog, _document, page) =>
    Promise.resolve(Ok(pagePicture(page))),
  );
  return fake.domicile;
};

/** A page with its number for a heading, over lines of text. */
const pagePicture = (page: number): string => {
  const lines = Array.from(
    { length: 18 },
    (_, line) =>
      `<rect x="12" y="${String(38 + line * 6)}" width="${String(line % 5 === 4 ? 52 : 86)}" height="2" fill="silver"/>`,
  );
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 110 156"><text x="12" y="26" font-size="12" font-family="serif" fill="teal">Part ${String(page)}</text>${lines.join("")}</svg>`,
  )}`;
};

/** Two installed applications; the browser is the default for PDFs. */
const installed = () =>
  dialogDesktop(
    fakeDesktop({}, undefined, undefined, {
      defaults: { "application/pdf": ["firefox.desktop"] },
      installed: [
        installedApp("firefox.desktop", "Firefox"),
        installedApp("org.gnome.Evince.desktop", "Document Viewer"),
      ],
    }),
  );

const fileChooser = PortalRequest.FileChooser(from("org.example.Editor", 3), {
  acceptLabel: undefined,
  choices: [
    {
      id: "encoding",
      initial: "utf8",
      label: "Encoding",
      options: [
        { id: "utf8", label: "UTF-8" },
        { id: "latin1", label: "Latin-1" },
      ],
    },
    { id: "readonly", initial: "false", label: "Read only", options: [] },
  ],
  currentFilter: undefined,
  currentFolder: undefined,
  currentName: undefined,
  directory: false,
  files: [],
  filters: [
    { extensions: ["txt", "md"], name: "Text" },
    { extensions: [], name: "All files" },
  ],
  home: "/home/me",
  mode: FileChooserMode.Open,
  multiple: true,
  title: "Open Notes",
});

/** A small home for the file chooser to list. */
const home = () =>
  dialogDesktop(
    fakeDesktop({
      "/home/me/Documents/letter.txt": "",
      "/home/me/Documents/report.pdf": "",
      "/home/me/notes.txt": "",
      "/home/me/Pictures/cat.png": "",
      "/home/me/todo.md": "",
    }),
  );

const remoteDesktop = PortalRequest.RemoteDesktop(
  from("org.example.Remote", 4),
  {
    clipboard: true,
    devices: { keyboard: true, pointer: true, touchscreen: false },
  },
);

const inputCapture = PortalRequest.InputCapture(
  from("org.example.Barrier", 5),
  { devices: { keyboard: true, pointer: true, touchscreen: false } },
);

const globalShortcuts = PortalRequest.GlobalShortcuts(
  from("org.example.Chat", 8),
  {
    shortcuts: [
      { description: "Push to talk", id: "talk", trigger: "CTRL+ALT+t" },
      { description: "Mute", id: "mute", trigger: "Meta+Return" },
      { description: "Deafen", id: "deafen", trigger: undefined },
    ],
    taken: [{ appId: "org.example.Recorder", chord: "Ctrl+Alt+t" }],
  },
);

const screenCast = PortalRequest.ScreenCast(from("us.zoom.Zoom", 2), {
  browserWindows: false,
  desk: undefined,
  multiple: false,
  region: true,
  sources: [
    CastSource.Window({ appId: "firefox", id: "app-3", title: "Notes" }),
    CastSource.Window({
      appId: "org.gnome.Evince",
      id: "app-4",
      title: "report.pdf",
    }),
    CastSource.Window({ appId: "", id: "app-5", title: "" }),
    CastSource.Monitor({
      description: "Dell Inc. DELL U3219Q",
      name: "drm-1",
      size: [1920, 1080],
    }),
    CastSource.Monitor({ description: "", name: "drm-2", size: [1280, 800] }),
  ],
});

/** A drawn desk of two monitors, 1600x500, standing in for a captured one. */
const deskFrame = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="500">
    <rect width="1000" height="500" fill="#2b6cb0"/>
    <rect x="1000" width="600" height="500" fill="#9f7aea"/>
    <rect x="80" y="60" width="520" height="340" fill="#f7fafc"/>
    <rect x="1080" y="120" width="420" height="260" fill="#1a202c"/>
    <circle cx="800" cy="380" r="60" fill="#f6ad55"/>
  </svg>`,
)}`;

const frozenDesk: FrozenDesk = {
  desk: { position: [0, 0], size: [1600, 500] },
  frame: deskFrame,
  height: 500,
  monitors: [
    {
      area: { height: 500, width: 1000, x: 0, y: 0 },
      description: "Dell Inc. DELL U3219Q",
      name: "DP-1",
    },
    {
      area: { height: 500, width: 600, x: 1000, y: 0 },
      description: "",
      name: "HDMI-A-1",
    },
  ],
  width: 1600,
  windows: [
    { appId: "org.gnome.TextEditor", id: "app-1", title: "Notes" },
    { appId: "kitty", id: "app-2", title: "~/src" },
  ],
};

const screenshot = PortalRequest.Screenshot(
  from("org.example.Shooter", 9),
  frozenDesk,
);

/** A screen cast picker over `frozenDesk`, browser windows offered. */
const screenCastOnDesk = PortalRequest.ScreenCast(from("com.google.Meet", 11), {
  browserWindows: true,
  desk: frozenDesk,
  multiple: false,
  region: true,
  sources: [
    CastSource.Window({
      appId: "org.gnome.TextEditor",
      id: "app-1",
      title: "Notes",
    }),
    CastSource.Window({ appId: "kitty", id: "app-2", title: "~/src" }),
    CastSource.Monitor({
      description: "Dell Inc. DELL U3219Q",
      name: "DP-1",
      size: [1000, 500],
    }),
    CastSource.Monitor({ description: "", name: "HDMI-A-1", size: [600, 500] }),
  ],
});

/** A browser window the engine lists, by `id` and `title`. */
const browserWindow = (id: string, title: string): BrowserWindow =>
  fakeBrowserWindow(id, "https://example.com", { profile: "default", title });

const pickColor = PortalRequest.PickColor(
  from("org.example.Paint", 10),
  frozenDesk,
);

const meta = {
  args: {
    domicile: pushing([access]),
    screen: undefined,
    screenOf: undefined,
    shellChords: undefined,
    shownWindows: undefined,
  },
  argTypes: {
    domicile: {
      control: false,
      table: { category: "Behavior" },
    },
    screen: {
      control: "text",
      table: { category: "Appearance" },
    },
    screenOf: {
      control: false,
      table: { category: "Appearance" },
    },
    shellChords: {
      control: "object",
      table: { category: "Behavior" },
    },
    shownWindows: {
      control: false,
      table: { category: "Behavior" },
    },
  },
  component: PortalDialogs,
  parameters: {
    docs: {
      description: {
        component:
          "Draws the dialogs applications ask for through xdg-desktop-portal and answers them.",
      },
    },
  },
  tags: ["autodocs"],
  title: "Overlays/PortalDialogs",
} satisfies Meta<typeof PortalDialogs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Access: Story = {
  args: {
    domicile: pushing([access]),
    screen: undefined,
    screenOf: undefined,
    shellChords: undefined,
    shownWindows: undefined,
  },
};

export const AppChooser: Story = {
  args: {
    domicile: reading(pushing([appChooser]), installed),
    screen: undefined,
    screenOf: undefined,
    shellChords: undefined,
    shownWindows: undefined,
  },
};

export const FileChooser: Story = {
  args: {
    domicile: reading(pushing([fileChooser]), home),
    screen: undefined,
    screenOf: undefined,
    shellChords: undefined,
    shownWindows: undefined,
  },
};

/**
 * A source picker for an application that may record one window or screen,
 * or draw a region.
 */
export const ScreenCast: Story = {
  args: {
    domicile: reading(pushing([screenCast]), installed),
    screen: undefined,
    screenOf: undefined,
  },
};

/**
 * The source picker previewing each source on the desk: the text editor
 * and one browser window are on screen; the terminal and the other
 * browser window are hidden, so they show their icons.
 */
export const ScreenCastPreviews: Story = {
  args: {
    domicile: reading(
      pushing(
        [screenCastOnDesk],
        [],
        [browserWindow("1", "Pull requests"), browserWindow("2", "Docs")],
      ),
      installed,
    ),
    screen: undefined,
    screenOf: undefined,
    shellChords: undefined,
    shownWindows: () => [
      ShownWindow.App("app-1", { height: 360, width: 520, x: 80, y: 40 }),
      ShownWindow.Browser("1", { height: 260, width: 420, x: 1080, y: 120 }),
    ],
  },
};

export const RemoteDesktop: Story = {
  args: {
    domicile: pushing([remoteDesktop]),
    screen: undefined,
    screenOf: undefined,
    shellChords: undefined,
    shownWindows: undefined,
  },
};

export const InputCapture: Story = {
  args: {
    domicile: pushing([inputCapture]),
    screen: undefined,
    screenOf: undefined,
    shellChords: undefined,
    shownWindows: undefined,
  },
};

export const Account: Story = {
  args: {
    domicile: pushing([account]),
    screen: undefined,
    screenOf: undefined,
  },
};

export const DynamicLauncher: Story = {
  args: {
    domicile: pushing([launcher]),
    screen: undefined,
    screenOf: undefined,
  },
};

export const Usb: Story = {
  args: {
    domicile: pushing([usb]),
    screen: undefined,
    screenOf: undefined,
  },
};

export const Print: Story = {
  args: {
    domicile: pushing([print([officePrinter])]),
    screen: undefined,
    screenOf: undefined,
  },
};

export const PrintWithPages: Story = {
  args: {
    domicile: printing(PrintPreview.Live, 3),
    screen: undefined,
    screenOf: undefined,
  },
};

export const PrintOffersPreview: Story = {
  args: {
    domicile: pushing([print([officePrinter], PrintPreview.Offered)]),
    screen: undefined,
    screenOf: undefined,
  },
};

export const PrintLaidOut: Story = {
  args: {
    domicile: printing(PrintPreview.Prepared, 1),
    screen: undefined,
    screenOf: undefined,
  },
};

export const PrintPagesFailed: Story = {
  args: {
    domicile: printing(PrintPreview.Live, undefined),
    screen: undefined,
    screenOf: undefined,
  },
};

export const NoPrinters: Story = {
  args: {
    domicile: pushing([print([])]),
    screen: undefined,
    screenOf: undefined,
  },
};

export const Capturing: Story = {
  args: {
    domicile: pushing(
      [],
      [
        CapturingSessions.RemoteDesktop(
          { appId: "org.example.Remote", id: 6 },
          remoteDesktop.body,
        ),
        CapturingSessions.InputCapture(
          { appId: "org.example.Barrier", id: 7 },
          inputCapture.body,
        ),
        CapturingSessions.ScreenCast(
          { appId: "us.zoom.Zoom", id: 8 },
          {
            sources: [
              Captured.Window({ appId: "", id: "app-3", title: "Notes" }),
              Captured.Monitor({ description: "", name: "drm-1" }),
            ],
          },
        ),
      ],
    ),
    screen: undefined,
    screenOf: undefined,
    shellChords: undefined,
    shownWindows: undefined,
  },
};

/** The shell's own source picker, for a screen recording. */
export const RecordPicker: Story = {
  args: {
    domicile: reading(
      pushing([{ ...screenCast, appId: SHELL_APP_ID }]),
      installed,
    ),
    screen: undefined,
    screenOf: undefined,
  },
};

/** The toolbar over the shell's own screen recording, a minute in. */
export const Recording: Story = {
  args: {
    domicile: pushing(
      [],
      [
        CapturingSessions.Recording(
          { appId: SHELL_APP_ID, id: 9 },
          {
            file: "/home/me/Videos/Screen recordings/a.webm",
            recordedMs: 0,
            runningSinceMs: Date.now() - 61_000,
            sources: [
              Captured.Monitor({ description: "Dell U3219Q", name: "drm-1" }),
            ],
          },
        ),
      ],
    ),
    screen: undefined,
    screenOf: undefined,
    shellChords: undefined,
    shownWindows: undefined,
  },
};

/** A paused recording's toolbar. */
export const RecordingPaused: Story = {
  args: {
    domicile: pushing(
      [],
      [
        CapturingSessions.Recording(
          { appId: SHELL_APP_ID, id: 9 },
          {
            file: "/home/me/Videos/Screen recordings/a.webm",
            recordedMs: 754_000,
            runningSinceMs: undefined,
            sources: [
              Captured.Monitor({ description: "Dell U3219Q", name: "drm-1" }),
            ],
          },
        ),
      ],
    ),
    screen: undefined,
    screenOf: undefined,
    shellChords: undefined,
    shownWindows: undefined,
  },
};

export const GlobalShortcuts: Story = {
  args: {
    domicile: pushing([globalShortcuts]),
    screen: undefined,
    screenOf: undefined,
    shellChords: ["Meta+Return"],
    shownWindows: undefined,
  },
};

export const Wallpaper: Story = {
  args: {
    domicile: reading(pushing([wallpaper]), withPicture),
    screen: undefined,
    screenOf: undefined,
  },
};

export const Screenshot: Story = {
  args: {
    domicile: pushing([screenshot]),
    screen: undefined,
    screenOf: undefined,
    shellChords: undefined,
    // The text editor on screen; the terminal is a hidden tab.
    shownWindows: () => [
      ShownWindow.App("app-1", { height: 360, width: 520, x: 80, y: 40 }),
    ],
  },
};

export const PickColor: Story = {
  args: {
    domicile: pushing([pickColor]),
    screen: undefined,
    screenOf: undefined,
    shellChords: undefined,
    shownWindows: undefined,
  },
};
