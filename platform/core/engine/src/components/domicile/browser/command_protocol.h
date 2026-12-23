// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_COMMAND_PROTOCOL_H_
#define COMPONENTS_DOMICILE_BROWSER_COMMAND_PROTOCOL_H_

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/files/file_path.h"
#include "base/functional/callback.h"
#include "base/functional/function_ref.h"
#include "base/time/time.h"
#include "base/types/expected.h"
#include "base/values.h"
#include "components/domicile/browser/browser_profiles.h"
#include "components/domicile/browser/extension_settings.h"
#include "components/domicile/browser/shell_source.h"
#include "components/domicile/browser/site_privacy.h"
#include "components/domicile/common/command_replies.h"
#include "components/domicile/common/written_lines.h"
#include "components/domicile/mojom/browser_windows.mojom-shared.h"
#include "components/domicile/mojom/web_view_guest.mojom-shared.h"
#include "components/domicile/mojom/web_view_names.mojom-shared.h"
#include "ui/gfx/geometry/rect.h"
#include "url/gurl.h"
#include "url/origin.h"

namespace domicile {

// The command protocol: requests a running engine accepts about the shell it
// serves. Each connection carries one JSON request line and one reply line.
// The lines are domicile-launch's `Command` and `Reply` (src/command.rs),
// whose schema (wire/command.schema.json) this engine's reader and writer are
// generated from: common/command_lines.h and common/command_replies.h. A
// request this engine cannot do is answered `{"type":"refused","why":...}`.
//
// `devtools` is how `domicile mcp` drives a browser window for an agent: one
// Chrome DevTools Protocol method sent to the window's page, answered with
// the method's result. Only the methods kDevToolsMethods names go through:
// enough to read the page's accessibility tree, click, type, scroll and
// navigate, and nothing that reads cookies or storage or runs script, plus
// Domicile's own methods for the file choosers an agent opens. A private
// window is never driven. `params` defaults to {}. `agent` names the agent
// seat it is sent for: a page it presses or keys in copies to and pastes from
// that seat's own clipboard. `site` is an origin, such as
// "https://example.com", for an agent the user let reach only some windows: the
// method is refused once the page is off it, and what the method sets off
// can't take the page to another.
// `set_log_levels` is `domicile set-log-level`: `min_level` is Chromium's
// minimum severity (0 INFO to 3 FATAL) and `vmodule` its `--vmodule`, in every
// engine process until the engine exits.
// `disable_while_typing` is `domicile disable-while-typing`: whether the
// touchpads rest while a keyboard types, set when the request says.
// The site permissions, extensions and media devices are the Settings app's,
// relayed by the supervisor (docs/SETTINGS.md), as is the site data.
// The history and browsing data are the History app's. Times are milliseconds
// since the Unix epoch, fractional to the microsecond, as `chrome.history`
// gives them.
//
// This file only parses and answers lines; the actions are injected so it can
// be tested with strings. chrome/browser/domicile/domicile_command_socket.cc
// owns the socket.

// The command protocol version.
//
// The supervisor and the engine ship separately (`engine-release.nix` pins the
// engine), so the two ends can run different revisions. Each request carries
// the version because there is no handshake. An engine that does not speak it
// refuses the request and names both versions.
inline constexpr int kCommandVersion = 1;

// Why `load_shell` loaded nothing while the shell window's first page has not
// committed. Matched whole by domicile-launch (`NO_SHELL_WINDOW` in
// command.rs), which asks again on it.
inline constexpr char kNoShellWindow[] =
    "this engine has no shell window to load a shell into";

// Runs once when `load_shell` loaded the shell, or with why it did not:
// kNoShellWindow, or why the new shell did not run (see ShellSwap).
using ShellLoaded =
    base::OnceCallback<void(base::expected<void, std::string> loaded)>;

// Carries out `load_shell`: serves this shell and shows it. Runs `loaded`
// once, possibly after returning, as the shell window's first page may still
// be loading and the new shell has yet to run.
using LoadShell =
    base::FunctionRef<void(const base::FilePath& root,
                           const std::string& module,
                           ShellFiles files,
                           const std::vector<std::string>& origins,
                           const wire::ShellPackage& package,
                           ShellLoaded loaded)>;

// Runs once with whether `run_app` opened its window: false if there is no
// shell to own it.
using WindowOpened = base::OnceCallback<void(bool opened)>;

// Carries out `run_app`: serves the app module `module` under `root` and opens
// an app window on it, at `#<fragment>` when there is one, which the app
// reads as `location.hash`. Runs `opened` once, possibly after returning, as
// the shell window's first page may still be loading. See
// docs/architecture/APP-MODULES.md.
using RunApp = base::FunctionRef<void(const base::FilePath& root,
                                      const std::string& module,
                                      std::optional<std::string> fragment,
                                      WindowOpened opened)>;

// How `open_url` opens an app window: its id, and what to do when one with
// that id is open. See mojom::BrowserWindows.OpenApp.
struct AppLaunch {
  // Empty for none.
  std::string id;
  mojom::AppReuse reuse = mojom::AppReuse::kNew;

  friend bool operator==(const AppLaunch&, const AppLaunch&) = default;
};

// Runs once with the id of the window `open_url` opened or reused, or with
// nothing when there is no shell to own it.
using UrlOpened =
    base::OnceCallback<void(std::optional<std::string> window)>;

// Carries out `open_url`: opens a browser window at `url`, or with `app` an app
// window, which the shell draws without an address bar. A new window is in
// browser profile `profile`, one the desk has, or for an empty one the
// profile `url`'s site opens in. A browser window opened for `agent`, an agent
// seat's id when not empty, is listed as that agent's. Runs `opened` once,
// possibly after returning, as for `run_app`.
using OpenUrl = base::FunctionRef<void(const GURL& url,
                                       std::optional<AppLaunch> app,
                                       const std::string& profile,
                                       const std::string& agent,
                                       UrlOpened opened)>;

// Whether the desk has browser profile `id`, so `open_url` can refuse one it
// does not instead of opening the window elsewhere.
using HasBrowserProfile = base::FunctionRef<bool(const std::string& id)>;

// One site's stored setting for one permission.
struct StoredSitePermission {
  url::Origin origin;
  mojom::WebViewPermission permission;
  mojom::WebViewPermissionSetting setting;
};

// Every permission's default and every site's stored setting.
struct SitePermissionList {
  SitePermissionList();
  SitePermissionList(const SitePermissionList&);
  SitePermissionList& operator=(const SitePermissionList&);
  ~SitePermissionList();

  std::vector<
      std::pair<mojom::WebViewPermission, mojom::WebViewPermissionSetting>>
      defaults;
  std::vector<StoredSitePermission> sites;
};

// Carries out `site_permissions`. Returns nothing if there is no shell, and so
// no profile to read.
using ListSitePermissions =
    base::FunctionRef<std::optional<SitePermissionList>()>;

// Carries out `set_site_permission`, storing the default as no setting.
// Returns false if there is no shell, and so no profile to store in.
using SetSitePermission =
    base::FunctionRef<bool(const url::Origin& origin,
                           mojom::WebViewPermission permission,
                           mojom::WebViewPermissionSetting setting)>;

// What one site changed in one profile (site_privacy.h).
struct StoredSitePrivacy {
  std::string profile;
  std::string site;
  SitePrivacySettings settings;
};

// What `set_site_privacy` changes for one site: each set value, none going
// back to the profile's.
struct SitePrivacyChange {
  SitePrivacyChange();
  SitePrivacyChange(const SitePrivacyChange&);
  SitePrivacyChange& operator=(const SitePrivacyChange&);
  ~SitePrivacyChange();

  friend bool operator==(const SitePrivacyChange&,
                         const SitePrivacyChange&) = default;

  // Unset: left as it is.
  std::optional<std::optional<AdBlockingMode>> block_ads_and_trackers;
  std::vector<std::pair<PageProtection, std::optional<bool>>> protections;
  // The selectors of what the user hid on the site to show again.
  std::vector<std::string> show;
};

// Runs once with every profile's sites with their own mode, or nothing if
// there is no shell, and so no profiles to read.
using SitePrivacyFound =
    base::OnceCallback<void(std::optional<std::vector<StoredSitePrivacy>>)>;

// Carries out `site_privacy`: runs `found` once every profile has loaded,
// possibly after returning.
using ListSitePrivacy = base::FunctionRef<void(SitePrivacyFound found)>;

// Carries out `set_site_privacy`: changes `site` in `profile`, or says why
// not.
using SetSitePrivacy = base::FunctionRef<base::expected<void, std::string>(
    const std::string& profile,
    const std::string& site,
    const SitePrivacyChange& change)>;

// Runs once with the id of the extension `load_unpacked` loaded, or the
// reason it did not load.
using UnpackedLoaded =
    base::OnceCallback<void(base::expected<std::string, std::string>)>;

// Carries out `load_unpacked`: loads the extension in `directory` into the
// shell's profile, then into the other browser profiles, where it stays until
// uninstalled. Runs `loaded` once, possibly after returning, when the shell's
// has it.
using LoadUnpacked =
    base::FunctionRef<void(const base::FilePath& directory,
                           UnpackedLoaded loaded)>;

// Carries out `uninstall_extension`, or says why it did not.
using UninstallExtension =
    base::FunctionRef<base::expected<void, std::string>(const std::string& id)>;

// Carries out `config_extensions`: the ids the desk's config installed, which
// only the config uninstalls. Returns nothing if there is no shell, and so no
// profile to read.
using ListConfigExtensions =
    base::FunctionRef<std::optional<std::vector<std::string>>()>;

// One of an extension's commands, as the Settings app lists it.
struct ListedCommand {
  std::string name;
  // Empty for its action's own.
  std::string description;
  // The keys that run it, as ui::Command spells them, or empty for none.
  std::string keys;
  // Keys it was given that `holder` holds instead, or empty for none.
  std::string blocked_keys;
  // Another command, or the desktop. Set with `blocked_keys`.
  std::string holder;
};

// An extension in the shell's profile, as the Settings app lists it.
struct InstalledExtension {
  InstalledExtension();
  InstalledExtension(const InstalledExtension&);
  InstalledExtension& operator=(const InstalledExtension&);
  ~InstalledExtension();

  std::string id;
  std::string name;
  std::string description;
  std::string version;
  bool enabled = false;
  // Its chrome://extensions settings, each unset where it cannot use it: in
  // private windows where its manifest keeps it out, file access and site
  // access where it asks for no sites, user scripts where it asks for no
  // chrome.userScripts. Its commands' keys are in `commands`.
  ExtensionSettings settings;
  // Its action's own first.
  std::vector<ListedCommand> commands;
  // Empty when the extension has no options page.
  GURL options_url;
  // The absolute path of its manifest icon closest to 128px, for a list to
  // draw; empty when its manifest names none. A path rather than the image,
  // so listing reads no files.
  std::string icon_path;
};

// Carries out `extensions`: every extension in the shell's profile, apps,
// themes and Chrome's own left out. Returns nothing if there is no shell, and
// so no profile to read.
using ListExtensions =
    base::FunctionRef<std::optional<std::vector<InstalledExtension>>()>;

// Carries out `set_extension_enabled` in browser profile `profile`, the
// shell's own when empty, or says why it did not.
using SetExtensionEnabled =
    base::FunctionRef<base::expected<void, std::string>(
        const std::string& id,
        bool enabled,
        const std::string& profile)>;

// One extension's switch in a browser profile, as `browser_profiles` lists
// it. `locked` when the config switches it, so the user cannot.
struct ListedProfileExtension {
  std::string id;
  bool enabled = false;
  bool locked = false;
};

// A browser profile, as `browser_profiles` lists it.
struct ListedBrowserProfile {
  ListedBrowserProfile();
  ListedBrowserProfile(const ListedBrowserProfile&);
  ListedBrowserProfile& operator=(const ListedBrowserProfile&);
  ~ListedBrowserProfile();

  std::string id;
  std::string name;
  std::string color;
  bool is_private = false;
  std::vector<ListedProfileExtension> extensions;
};

// A site the desk opens in a profile other than the default: the config's
// (`pinned` false), or one the user pinned.
struct ListedBrowserSite {
  std::string site;
  std::string profile;
  bool pinned = false;
};

// Everything `browser_profiles` lists.
struct BrowserProfileList {
  BrowserProfileList();
  BrowserProfileList(const BrowserProfileList&);
  BrowserProfileList& operator=(const BrowserProfileList&);
  ~BrowserProfileList();

  std::vector<ListedBrowserProfile> profiles;
  std::string default_profile;
  std::string default_private_profile;
  std::vector<ListedBrowserSite> sites;
};

// Runs once with what `browser_profiles` lists, or nothing if there is no
// shell, and so no profiles to read.
using BrowserProfilesFound =
    base::OnceCallback<void(std::optional<BrowserProfileList>)>;

// Carries out `browser_profiles`: runs `found` once every profile has
// loaded, so each lists its extensions, possibly after returning.
using ListBrowserProfiles = base::FunctionRef<void(BrowserProfilesFound found)>;

// Carries out `pin_browser_site`: opens `site` in `profile` from now on (the
// default profile unpins it), or says why not.
using PinBrowserSite =
    base::FunctionRef<base::expected<void, std::string>(
        const std::string& site,
        const std::string& profile)>;

// Carries out `configure_extension`: sets each of `settings` that is set, or
// says why it did not.
using ConfigureExtension =
    base::FunctionRef<base::expected<void, std::string>(
        const std::string& id,
        const ExtensionSettings& settings)>;

// A camera or a microphone.
struct MediaDevice {
  // The system's id for it, which Chrome's device preference stores.
  std::string id;
  std::string name;
};

// Each kind's devices, most preferred first. A site that names no device gets
// the first.
struct MediaDeviceList {
  MediaDeviceList();
  MediaDeviceList(const MediaDeviceList&);
  MediaDeviceList& operator=(const MediaDeviceList&);
  ~MediaDeviceList();

  std::vector<MediaDevice> cameras;
  std::vector<MediaDevice> microphones;
};

enum class MediaDeviceKind { kCamera, kMicrophone };

// Runs once when a command that answers later is done, or with why it is not.
using CommandDone = base::OnceCallback<void(base::expected<void, std::string>)>;

// Runs once with what `media_devices` lists, or nothing if there is no shell,
// and so no profile whose preference ranks them.
using MediaDevicesFound =
    base::OnceCallback<void(std::optional<MediaDeviceList>)>;

// Carries out `media_devices`: runs `found` once the devices are listed,
// possibly after returning, as nothing lists them before the first ask.
using ListMediaDevices = base::FunctionRef<void(MediaDevicesFound found)>;

// Carries out `set_media_device`: sites that ask for a `kind` without naming a
// device get `id`. Runs `done` once the devices are listed, with why not when
// there is no such device.
using SetMediaDevice = base::FunctionRef<
    void(MediaDeviceKind kind, const std::string& id, CommandDone done)>;

// What `history` looks for: like `chrome.history.search` from the start of
// time.
struct HistorySearch {
  // Matched against each page's title and address; empty matches every page.
  std::string text;
  // Only visits before this count.
  base::Time end_time;
  int max_results = 0;
};

// A page in the history, as the History app lists it.
struct HistoryEntry {
  HistoryEntry();
  HistoryEntry(const HistoryEntry&);
  HistoryEntry& operator=(const HistoryEntry&);
  ~HistoryEntry();

  GURL url;
  std::string title;
  // The page's cached favicon as a PNG, or empty when there is none.
  std::vector<uint8_t> favicon_png;
};

// Runs once with the pages `history` found, most recently visited first, or
// why it could not look.
using HistoryFound = base::OnceCallback<void(
    base::expected<std::vector<HistoryEntry>, std::string>)>;

// Carries out `history` in the shell's profile. Runs `found` once, possibly
// after returning.
using SearchHistory =
    base::FunctionRef<void(const HistorySearch& search, HistoryFound found)>;

// Runs once with the times of a page's visits, or why it could not look.
using VisitsFound = base::OnceCallback<void(
    base::expected<std::vector<base::Time>, std::string>)>;

// Carries out `visits`: every visit to `url` in the shell's profile. Runs
// `found` once, possibly after returning.
using ListVisits = base::FunctionRef<void(const GURL& url, VisitsFound found)>;

// Carries out `delete_history`: removes the visits at exactly these times, as
// their user would. Runs `done` once, possibly after returning.
using DeleteVisits =
    base::FunctionRef<void(const std::vector<base::Time>& visits,
                           CommandDone done)>;

// A visit made in another browser.
struct ImportedVisit {
  // An `http:` or `https:` page.
  GURL url;
  // The page's title, or empty when the other browser had none.
  std::string title;
  base::Time time;
  // Whether the user typed the address.
  bool typed = false;
};

// Runs once with how many visits `import_visits` added, or why it could not.
using VisitsImported =
    base::OnceCallback<void(base::expected<int, std::string> added)>;

// Carries out `import_visits`: adds to the shell's profile each visit it does
// not have. Runs `imported` once, possibly after returning.
using ImportVisits =
    base::FunctionRef<void(std::vector<ImportedVisit> visits,
                           VisitsImported imported)>;

// Carries out `remove_imported_visits`: removes every visit `import_visits`
// added, as their user would. Runs `done` once, possibly after returning.
using RemoveImportedVisits = base::FunctionRef<void(CommandDone done)>;

// The kinds of data `clear_browsing_data` clears, as `chrome.browsingData`
// names them.
enum class BrowsingDataKind {
  kCache,
  kCacheStorage,
  kCookies,
  kDownloads,
  kFileSystems,
  kFormData,
  kHistory,
  kIndexedDB,
  kLocalStorage,
  kPasswords,
  kServiceWorkers,
  kWebSQL,
};

// What `clear_browsing_data` clears.
struct BrowsingDataClearing {
  BrowsingDataClearing();
  BrowsingDataClearing(const BrowsingDataClearing&);
  BrowsingDataClearing& operator=(const BrowsingDataClearing&);
  ~BrowsingDataClearing();

  // Data changed since this; null for all time.
  base::Time since;
  std::vector<BrowsingDataKind> kinds;
  // Only these sites' data, or every site's when empty. Only kinds kept per
  // site may be cleared per site.
  std::vector<url::Origin> origins;
};

// Carries out `clear_browsing_data` in the shell's profile. Runs `done` once,
// possibly after returning.
using ClearBrowsingData =
    base::FunctionRef<void(const BrowsingDataClearing& clearing,
                           CommandDone done)>;

// The data one host stores: cookies, local storage, IndexedDB and the rest.
struct StoredSiteData {
  std::string host;
  // On disk, summed over every kind.
  uint64_t bytes = 0;
  uint64_t cookies = 0;
};

// Runs once with every host that stores data, or why it could not look.
using SiteDataFound = base::OnceCallback<void(
    base::expected<std::vector<StoredSiteData>, std::string>)>;

// Carries out `site_data` in the shell's profile. Runs `found` once, possibly
// after returning.
using ListSiteData = base::FunctionRef<void(SiteDataFound found)>;

// Carries out `clear_site_data`: removes everything `host` stores in the
// shell's profile. Runs `done` once, possibly after returning.
using ClearSiteData =
    base::FunctionRef<void(const std::string& host, CommandDone done)>;

// Carries out `engine_flags`: Chromium's flags as the engine has them.
using ListFlags = base::FunctionRef<command_wire::EngineFlags()>;

// Carries out `set_engine_flag`: sets `flag` to its option at index `option`,
// with `text` if it takes some, from the engine's next start.
using SetFlag = base::FunctionRef<base::expected<void, std::string>(
    const std::string& flag,
    uint32_t option,
    const std::optional<std::string>& text)>;

// Carries out `reset_engine_flags`, from the engine's next start.
using ResetFlags = base::FunctionRef<void()>;

// Carries out `disable_while_typing`: sets whether the touchpads rest while a
// keyboard types when `enabled` has a value, and returns whether they do. Says
// why not where the engine reads no touchpad.
using DisableWhileTyping =
    base::FunctionRef<base::expected<bool, std::string>(
        std::optional<bool> enabled)>;

// Domicile's own `devtools` methods, which the engine answers itself: a file
// request an agent's press or key set off waits for the agent, not the shell;
// the `alert()`, `confirm()`, `prompt()` or `beforeunload` the shell shows for
// a page, which answers nothing else until it is closed; pressing an element
// of the shell's that something covers; whether a page still loads, which
// DevTools answers only as events; and closing a browser window as the shell's
// close does.
//
//   Domicile.fileChooser -> {"chooser":{"origin":"https://example.com",
//                            "mode":"open-multiple",
//                            "accept":["mp4"],"suggestedName":"",
//                            "folder":""}}, or {} when none waits
//   Domicile.chooseFiles {"files":["/abs/path"]} or {"cancel":true} -> {}
//   Domicile.dialog -> {"dialog":{"type":"prompt","message":"Name?",
//                      "defaultValue":"Ann"}}, or {} when none is shown
//   Domicile.answerDialog {"accept":true,"text":"Bob"} -> {}; `text` is a
//                         prompt's, empty when left out
//   Domicile.press {"backendNodeId":7,"x":10,"y":20} -> {"pressed":true}, or
//                  false, and nothing pressed, when the shell's element is
//                  what a click at that point of its page would reach
//   Domicile.loading -> {"loading":true}, from a navigation's start until
//                       its page and frames stop loading
//   Domicile.close -> {}, then the window closes once its page agrees
//   Domicile.focus -> {}, then the shell shows the window and gives it the
//                     user's keyboard, unless it decides not to. Refused for
//                     an agent, whose keyboard is its own seat's.
//
// `mode` and the rest are the `domicile-file-chooser` event's, and a
// dialog's are the `domicile-dialog` event's. See
// docs/architecture/AGENT-SEATS.md.
inline constexpr char kFileChooserMethod[] = "Domicile.fileChooser";
inline constexpr char kChooseFilesMethod[] = "Domicile.chooseFiles";
inline constexpr char kDialogMethod[] = "Domicile.dialog";
inline constexpr char kAnswerDialogMethod[] = "Domicile.answerDialog";
inline constexpr char kPressMethod[] = "Domicile.press";
inline constexpr char kLoadingMethod[] = "Domicile.loading";
inline constexpr char kCloseMethod[] = "Domicile.close";
inline constexpr char kFocusMethod[] = "Domicile.focus";

// The methods `devtools` sends: Chrome DevTools Protocol methods and
// Domicile's own. Page.navigate goes only to http and https addresses.
// Runtime.evaluate runs an agent's script in the page: `domicile mcp` sends
// it only for a window the user let the agent reach, the shell's page only
// with the whole desk, which runs any program anyway.
inline constexpr std::string_view kDevToolsMethods[] = {
    kAnswerDialogMethod,
    kChooseFilesMethod,
    kCloseMethod,
    kDialogMethod,
    kFileChooserMethod,
    kFocusMethod,
    kLoadingMethod,
    kPressMethod,
    "Accessibility.getFullAXTree",
    "Accessibility.getPartialAXTree",
    "Accessibility.queryAXTree",
    "DOM.focus",
    "DOM.getBoxModel",
    "DOM.getContentQuads",
    "DOM.scrollIntoViewIfNeeded",
    "DOMSnapshot.captureSnapshot",
    "Input.dispatchKeyEvent",
    "Input.dispatchMouseEvent",
    "Input.insertText",
    // A whole gesture each: `devtools` sends every method on a session of its
    // own, and Input.dispatchTouchEvent needs its touchStart on the same one.
    "Input.synthesizeScrollGesture",
    "Input.synthesizeTapGesture",
    "Page.captureScreenshot",
    "Page.getLayoutMetrics",
    "Page.getNavigationHistory",
    "Page.navigate",
    "Page.navigateToHistoryEntry",
    "Page.reload",
    "Runtime.evaluate",
};

// Whether `devtools` sending `method` with `params` can give a page user
// activation, which lets it open a file chooser or use the clipboard: a press,
// a key, a tap or a swipe. A tap and a swipe are whole gestures and carry no
// `type`. A swipe counts too, since its touch sequence is the page's to read.
bool GivesUserActivation(std::string_view method,
                         const base::DictValue& params);

// Whether `devtools` sending `method` can set off a navigation: input, a
// script, what a page's own script hears (a focus, a scroll), or a navigation
// itself. A read can't.
bool CanNavigate(std::string_view method);
// Whether `method` can run a page's own handlers for input, focus or scrolling:
// a hover, inserted text and a focus as well as a press.
bool RunsPageHandlers(std::string_view method);

// Runs once with a `devtools` method's result, or why there is none: no such
// window, a private one, or the method's own error.
using DevToolsAnswered =
    base::OnceCallback<void(base::expected<base::DictValue, std::string>)>;

// Carries out `devtools`: sends `method` with `params` to browser window
// `window`'s page, for agent seat `agent` when one is named, kept on `site`
// when one is. `only_shared` is for an agent the user shared only some windows
// with, which reaches no other local file from one. Runs `answered` once,
// possibly after returning.
using SendDevTools =
    base::FunctionRef<void(const std::string& window,
                           const std::optional<std::string>& agent,
                           const std::optional<url::Origin>& site,
                           bool only_shared,
                           const std::string& method,
                           base::DictValue params,
                           DevToolsAnswered answered)>;

// What a `debug_pipe` asked for.
struct DebugPipe {
  // The agent seat its input is, such as "agent-3".
  std::string agent;
  // Whether it reaches the shell's page too, which names private windows.
  bool shell = false;
};

// Carries out `debug_pipe`: once its reply is sent, its connection carries
// DevTools Protocol messages for the script on it. Run before the reply.
using StartDebugPipe = base::FunctionRef<void(const DebugPipe& pipe)>;

// Runs once with the id of the browser window DevTools is open in, or why it
// isn't.
using DevToolsOpened =
    base::OnceCallback<void(base::expected<std::string, std::string> window)>;

// Carries out `open_devtools`: opens Chrome DevTools for the user, in a
// browser window of its own, on browser window `window`'s page, or the
// shell's page for "shell". Focuses that DevTools window instead when
// one is open for the page. Runs `opened` once, possibly after returning.
using OpenDevToolsFor =
    base::FunctionRef<void(const std::string& window, DevToolsOpened opened)>;

// A browser window as the user has it now, for `browser_windows`.
struct BrowserWindowLayout {
  std::string id;
  // Whether the shell's focused page is this window's.
  bool focused = false;
  // Its page's size in CSS pixels as the shell lays it out; 0 by 0 while the
  // shell doesn't draw it.
  int width = 0;
  int height = 0;
  // The renderer process its page's main frame is in; 0 for none.
  int pid = 0;
};

// Carries out `browser_windows`: every browser window, in open order.
using ListBrowserWindowLayouts =
    base::FunctionRef<std::vector<BrowserWindowLayout>()>;

// Runs once with where private pages are drawn, in the shell page's CSS
// pixels, or why the engine can't tell.
using PrivateAreasFound = base::OnceCallback<void(
    base::expected<std::vector<gfx::Rect>, std::string> areas)>;

// Carries out `private_areas`: each private page the shell draws, and each
// element of the shell's marked `data-domicile-private`, such as a private
// window's title. Runs `found` once, possibly after returning.
using FindPrivateAreas = base::FunctionRef<void(PrivateAreasFound found)>;

// The card over a shell the user is trying.
using TrialCard = command_wire::CommandShowTrialCard;

// Runs once with what the user picked or that the card is gone, or why the
// engine can't show it.
using TrialCardAnswered = base::OnceCallback<void(
    base::expected<command_wire::ReplyTrialCard, std::string> answer)>;

// Carries out `show_trial_card`, in place of any older card that is up. Runs
// `answered` as late as the user likes.
using ShowTrialCardOver =
    base::FunctionRef<void(const TrialCard& card, TrialCardAnswered answered)>;

// Carries out `hide_trial_card`, for any card older than `revision`.
using HideTrialCardNow = base::FunctionRef<void(uint32_t revision)>;

// Carries out `set_log_levels`: logs at `min_level` and VLOGs at `vmodule` in
// every engine process, and in those started later.
using SetLogLevels =
    base::FunctionRef<void(int min_level, const std::string& vmodule)>;

// What each command does, injected so this file can be tested with strings.
struct CommandActions {
  LoadShell load_shell;
  RunApp run_app;
  OpenUrl open_url;
  HasBrowserProfile has_browser_profile;
  ListSitePermissions list_site_permissions;
  SetSitePermission set_site_permission;
  ListSitePrivacy list_site_privacy;
  SetSitePrivacy set_site_privacy;
  LoadUnpacked load_unpacked;
  UninstallExtension uninstall_extension;
  ListConfigExtensions list_config_extensions;
  ListExtensions list_extensions;
  SetExtensionEnabled set_extension_enabled;
  ConfigureExtension configure_extension;
  ListBrowserProfiles list_browser_profiles;
  PinBrowserSite pin_browser_site;
  ListMediaDevices list_media_devices;
  SetMediaDevice set_media_device;
  SearchHistory search_history;
  ListVisits list_visits;
  DeleteVisits delete_visits;
  ImportVisits import_visits;
  RemoveImportedVisits remove_imported_visits;
  ClearBrowsingData clear_browsing_data;
  ListSiteData list_site_data;
  ClearSiteData clear_site_data;
  ListFlags list_flags;
  SetFlag set_flag;
  ResetFlags reset_flags;
  DisableWhileTyping disable_while_typing;
  SendDevTools send_devtools;
  StartDebugPipe start_debug_pipe;
  OpenDevToolsFor open_devtools;
  SetLogLevels set_log_levels;
  ListBrowserWindowLayouts list_browser_windows;
  FindPrivateAreas find_private_areas;
  ShowTrialCardOver show_trial_card;
  HideTrialCardNow hide_trial_card;
};

// Receives the reply line, including its trailing newline.
using CommandReply = base::OnceCallback<void(std::string)>;

// Answers one request line (without its newline). `reply` runs once: before
// this returns, except for `load_shell`, `run_app`, `open_url`,
// `load_unpacked`, `browser_profiles`, `site_privacy`, `history`, `visits`,
// `delete_history`, `import_visits`, `remove_imported_visits`,
// `clear_browsing_data`, `site_data`, `clear_site_data`, `devtools`,
// `open_devtools` and `private_areas`, which answer once their action is done,
// and `show_trial_card`, which answers once the user
// picks something on the card or it is gone.
//
// AwaitsTheUser says which lines are the last kind.
void AnswerCommand(std::string_view line,
                   const CommandActions& actions,
                   CommandReply reply);

// Whether `line` is a request answered once the user acts, however long they
// take, as `show_trial_card` is.
bool AwaitsTheUser(std::string_view line);

// Returns the refusal reply line for `why`.
//
// Public so the socket can refuse a peer that never ends a line with the same
// reply shape.
std::string RefusedCommand(std::string_view why);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_COMMAND_PROTOCOL_H_
