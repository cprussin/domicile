import type { Permission } from "@domicile-desktop/sdk/permission";
import type { Icon } from "@phosphor-icons/react";
import { AppWindowIcon } from "@phosphor-icons/react/dist/ssr/AppWindow";
import { BatteryHighIcon } from "@phosphor-icons/react/dist/ssr/BatteryHigh";
import { BellIcon } from "@phosphor-icons/react/dist/ssr/Bell";
import { BellRingingIcon } from "@phosphor-icons/react/dist/ssr/BellRinging";
import { BluetoothIcon } from "@phosphor-icons/react/dist/ssr/Bluetooth";
import { BrowsersIcon } from "@phosphor-icons/react/dist/ssr/Browsers";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { CoffeeIcon } from "@phosphor-icons/react/dist/ssr/Coffee";
import { CommandIcon } from "@phosphor-icons/react/dist/ssr/Command";
import { CpuIcon } from "@phosphor-icons/react/dist/ssr/Cpu";
import { CursorClickIcon } from "@phosphor-icons/react/dist/ssr/CursorClick";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/ssr/DownloadSimple";
import { FileMagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/FileMagnifyingGlass";
import { FolderOpenIcon } from "@phosphor-icons/react/dist/ssr/FolderOpen";
import { GlobeIcon } from "@phosphor-icons/react/dist/ssr/Globe";
import { HandPalmIcon } from "@phosphor-icons/react/dist/ssr/HandPalm";
import { KeyboardIcon } from "@phosphor-icons/react/dist/ssr/Keyboard";
import { LinkIcon } from "@phosphor-icons/react/dist/ssr/Link";
import { ListIcon } from "@phosphor-icons/react/dist/ssr/List";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/ssr/Microphone";
import { MonitorIcon } from "@phosphor-icons/react/dist/ssr/Monitor";
import { MonitorPlayIcon } from "@phosphor-icons/react/dist/ssr/MonitorPlay";
import { MusicNotesIcon } from "@phosphor-icons/react/dist/ssr/MusicNotes";
import { PasswordIcon } from "@phosphor-icons/react/dist/ssr/Password";
import { PlugsIcon } from "@phosphor-icons/react/dist/ssr/Plugs";
import { PuzzlePieceIcon } from "@phosphor-icons/react/dist/ssr/PuzzlePiece";
import { RobotIcon } from "@phosphor-icons/react/dist/ssr/Robot";
import { ScreencastIcon } from "@phosphor-icons/react/dist/ssr/Screencast";
import { ShapesIcon } from "@phosphor-icons/react/dist/ssr/Shapes";
import { SparkleIcon } from "@phosphor-icons/react/dist/ssr/Sparkle";
import { SpeakerHighIcon } from "@phosphor-icons/react/dist/ssr/SpeakerHigh";
import { SunIcon } from "@phosphor-icons/react/dist/ssr/Sun";
import { TerminalIcon } from "@phosphor-icons/react/dist/ssr/Terminal";
import { TerminalWindowIcon } from "@phosphor-icons/react/dist/ssr/TerminalWindow";
import { UserCircleIcon } from "@phosphor-icons/react/dist/ssr/UserCircle";
import { WifiHighIcon } from "@phosphor-icons/react/dist/ssr/WifiHigh";
import "../stylesheet";

type Props = {
  permission: Permission;
  /** CSS pixels, square. */
  size: number;
};

/** What a permission a shell may have looks like, in the color of its text. */
export const ShellPermissionIcon = ({ permission, size }: Props) => {
  const Drawn = ICONS[permission];
  return <Drawn aria-hidden size={size} />;
};

const ICONS: Readonly<Record<Permission, Icon>> = {
  agents: RobotIcon,
  "app-requests": HandPalmIcon,
  apps: AppWindowIcon,
  assistant: SparkleIcon,
  battery: BatteryHighIcon,
  bluetooth: BluetoothIcon,
  brightness: SunIcon,
  browser: BrowsersIcon,
  casting: ScreencastIcon,
  "clipboard-history": ClipboardTextIcon,
  commands: TerminalWindowIcon,
  dbus: PlugsIcon,
  dictation: MicrophoneIcon,
  displays: MonitorIcon,
  downloads: DownloadSimpleIcon,
  extensions: PuzzlePieceIcon,
  files: FolderOpenIcon,
  "fill-logins": PasswordIcon,
  hardware: CpuIcon,
  "icon-theme": ShapesIcon,
  "keep-awake": CoffeeIcon,
  links: LinkIcon,
  media: MusicNotesIcon,
  menus: ListIcon,
  network: WifiHighIcon,
  "notification-center": BellRingingIcon,
  notify: BellIcon,
  "plain-keys": CommandIcon,
  programs: TerminalIcon,
  "read-pages": CursorClickIcon,
  screen: MonitorPlayIcon,
  "screen-keyboard": KeyboardIcon,
  "search-files": FileMagnifyingGlassIcon,
  "signed-in-pages": UserCircleIcon,
  sound: SpeakerHighIcon,
  "web-pages": GlobeIcon,
};
