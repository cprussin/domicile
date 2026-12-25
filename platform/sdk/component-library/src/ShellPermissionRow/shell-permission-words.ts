import type { Permission } from "@domicile-desktop/sdk/permission";

export type ShellPermissionWords = {
  /**
   * What the shell could do, as a sentence of its own, where `means` is not
   * one. For a question about this permission alone.
   */
  alone?: string | undefined;
  /** What it lets a shell do, such as "See your screen". */
  does: string;
  /** What that takes in, said to someone who has not thought about it. */
  means: string;
};

/**
 * What each permission a shell may have means to the person allowing it, for
 * the question Domicile asks and the switches in Settings.
 */
export const SHELL_PERMISSION_WORDS: Readonly<
  Record<Permission, ShellPermissionWords>
> = {
  agents: {
    does: "Control your AI agents",
    means: "It could stop them, answer them and give them windows.",
  },
  "app-requests": {
    does: "Answer your apps for you",
    means: "It could share your screen or camera without asking you.",
  },
  apps: { does: "Open your apps", means: "And see which ones you have." },
  assistant: {
    does: "Use the assistant for you",
    means: "It could then do anything the assistant can, and say yes for you.",
  },
  battery: { does: "See your battery", means: "How charged it is." },
  bluetooth: {
    does: "Control Bluetooth",
    means: "See your devices and connect them.",
  },
  brightness: {
    does: "Set your screen's brightness",
    means: "And read how bright the room is.",
  },
  browser: {
    does: "Show your browser",
    means: "Its windows, and what pages ask for, such as your camera.",
  },
  casting: {
    does: "Cast to your TVs",
    means: "Find the ones on your network and play to them.",
  },
  "clipboard-history": {
    does: "See what you copy",
    means: "Including passwords you copy.",
  },
  commands: {
    does: "Run the commands in your settings",
    means: "The programs your settings list, such as your terminal.",
  },
  dbus: {
    does: "Control other programs",
    means: "It could have your apps and system do almost anything you can.",
  },
  dictation: {
    does: "Hear what you say",
    means: "It could listen whenever it likes, and gets your words as text.",
  },
  displays: {
    does: "Set up your monitors",
    means: "Turn them on and off, and warm their colors.",
  },
  downloads: {
    does: "Control your downloads",
    means: "See, cancel and clear them.",
  },
  extensions: {
    does: "Control your browser extensions",
    means: "Run them, and turn them on and off.",
  },
  files: {
    does: "Read and change all your files",
    means: "It could also delete them, or give them to a website.",
  },
  "fill-logins": {
    does: "Fill in your logins",
    means: "Find where your apps ask you to sign in, and type there.",
  },
  hardware: {
    does: "Read about your computer",
    means: "Such as how hot it is, and what you plug in.",
  },
  "icon-theme": { does: "Use your icons", means: "The set you picked." },
  "keep-awake": {
    does: "Keep your screen on",
    means: "Even while you're away.",
  },
  links: {
    does: "Open links",
    means: "A link can carry information to a website.",
  },
  media: { does: "Control what's playing", means: "And see what it is." },
  menus: {
    does: "Show your apps' tray icons",
    means: "And click them and their menus.",
  },
  network: {
    does: "Control Wi-Fi",
    means: "See the networks near you, join them and leave them.",
  },
  "notification-center": {
    does: "Read your notifications",
    means: "And press their buttons and reply for you.",
  },
  notify: { does: "Show notifications", means: "Ones of its own." },
  "plain-keys": {
    does: "Listen for single keys",
    means: "It hears each key it picks, whatever window you type in.",
  },
  programs: {
    does: "Run any program",
    means: "It could then read all your files and do anything you can.",
  },
  "read-pages": {
    does: "Read and click in the web pages you open",
    means: "Including your mail and your bank, signed in as you.",
  },
  screen: {
    alone:
      "It could take pictures and videos of everything on it, whenever it likes.",
    does: "See your screen",
    means: "Pictures and videos of everything on it.",
  },
  "screen-keyboard": {
    does: "Type for you",
    means: "And read the box you're typing in, as an on-screen keyboard does.",
  },
  "search-files": {
    does: "Find your files",
    means: "By name. It can't see what's in them.",
  },
  "signed-in-pages": {
    does: "Use any website as you",
    means: "It could read your mail or post in your name, without showing you.",
  },
  sound: {
    does: "Control sound",
    means: "Volumes, and which speakers and microphones you use.",
  },
  "web-pages": {
    does: "Read any web page",
    means: "On your home network too. It isn't signed in as you there.",
  },
};

/** Those that let a shell do nearly anything, drawn as a warning. */
const NEARLY_EVERYTHING: ReadonlySet<Permission> = new Set([
  "assistant",
  "dbus",
  "files",
  "programs",
]);

export const allowsNearlyEverything = (permission: Permission): boolean =>
  NEARLY_EVERYTHING.has(permission);
