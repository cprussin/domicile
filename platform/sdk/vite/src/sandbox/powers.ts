// The page's globals that reach past it. The sandbox takes them off the
// window, and gives each package its own, checked against its policy. See
// docs/architecture/RUNTIME-SANDBOX.md#the-shell-page.

/** Those a package may have, checked: see `runtime/globals.ts`. */
export const GIVEN_POWERS = [
  "EventSource",
  "RTCPeerConnection",
  "SharedWorker",
  "WebSocket",
  "WebTransport",
  "Worker",
  "XMLHttpRequest",
  "fetch",
] as const;

export type GivenPower = (typeof GIVEN_POWERS)[number];

/** Those no package gets. */
export const REMOVED_POWERS = [
  "WebSocketStream",
  // Makes elements from a style sheet, past the checks in runtime/frames.ts.
  "XSLTProcessor",
  "documentPictureInPicture",
  "fetchLater",
  // A window it opens has every power.
  "open",
  "webkitRTCPeerConnection",
] as const;

/**
 * Those only the shell's own packages get, never a dependency: what the shell
 * stored, and what asks the user or the machine for something.
 */
export const TREE_POWERS = [
  "BroadcastChannel",
  "IdentityCredential",
  "LanguageModel",
  "Notification",
  "PaymentRequest",
  "PresentationRequest",
  "SpeechRecognition",
  "caches",
  "chrome",
  "cookieStore",
  "getScreenDetails",
  "indexedDB",
  "launchQueue",
  "localStorage",
  "navigation",
  "queryLocalFonts",
  "sessionStorage",
  "showDirectoryPicker",
  "showOpenFilePicker",
  "showSaveFilePicker",
  "speechSynthesis",
  "webkitRequestFileSystem",
  "webkitResolveLocalFileSystemURL",
  "webkitSpeechRecognition",
] as const;

/**
 * What any package may read of the navigator: what the machine is. A
 * dependency gets nothing else of it, so a new member starts out refused.
 */
export const OPEN_NAVIGATOR: ReadonlySet<string> = new Set([
  "appCodeName",
  "appName",
  "appVersion",
  "connection",
  "cookieEnabled",
  "cpuPerformance",
  "deviceMemory",
  "devicePosture",
  "doNotTrack",
  "globalPrivacyControl",
  "hardwareConcurrency",
  "javaEnabled",
  "language",
  "languages",
  "maxTouchPoints",
  "mediaCapabilities",
  "mimeTypes",
  "onLine",
  "pdfViewerEnabled",
  "platform",
  "plugins",
  "product",
  "productSub",
  "scheduling",
  "userActivation",
  "userAgent",
  "userAgentData",
  "vendor",
  "vendorSub",
  "virtualKeyboard",
  "webdriver",
]);
