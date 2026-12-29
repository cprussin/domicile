// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT
//
// Generated from `platform/core/launch/wire/command.schema.json` by
// `platform/sdk/core/codegen/generate-wire.ts`. Do not edit. Change
// `platform/core/launch/src/command.rs`, write its schema afresh (see
// `tests/command_schema.rs` there) and run `bun run generate` in
// `platform/sdk/core`.
//
// The command socket's requests, as structs, and their reader: what
// `domicile` asks the engine. A key it does not know is ignored.

#ifndef COMPONENTS_DOMICILE_COMMON_COMMAND_LINES_H_
#define COMPONENTS_DOMICILE_COMMON_COMMAND_LINES_H_

#include <array>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <variant>
#include <vector>

#include "base/containers/flat_map.h"
#include "base/types/expected.h"
#include "base/values.h"

namespace domicile::command_wire {

// A site a shell may use as the user: [`Permission::SignedInPages`] there
// alone.
struct ListedSite {
  // Why it wants to, in its own words, where its package lists the site.
  std::optional<std::string> reason;
  // The website a shell may use, as its origin: `https://mail.example.com`. Not
  // one over http, which anyone on the way could answer for.
  std::string site;

  friend bool operator==(const ListedSite&, const ListedSite&) = default;
};

// The package a shell is. The names are text here because a site's
// permissions already have the name `Permission` on this socket.
struct Package {
  // Left out unless it came with Domicile.
  std::optional<bool> bundled;
  // Its name for itself. Left out when it has none.
  std::optional<std::string> name;
  // Left out for a package with no list, which allows everything.
  std::optional<std::vector<std::string>> permissions;
  // What it may use on one site each, beyond `permissions`. Left out for
  // none.
  std::optional<std::vector<ListedSite>> sites;
  std::string spec;

  friend bool operator==(const Package&, const Package&) = default;
};

struct CommandLoadShell {
  // Left out for a directory, which every engine reads.
  std::optional<bool> dev_server;
  std::string module;
  // Left out for none.
  std::optional<std::vector<std::string>> origins;
  // The package the shell is.
  Package package;
  std::string root;
  uint32_t version = 0;

  friend bool operator==(const CommandLoadShell&,
                         const CommandLoadShell&) = default;
};

// What the card over a tried shell says of the changes made to it.
struct TrialChanges {
  // Whether one is being made.
  bool changing = false;
  // How many changes Undo can take back.
  uint32_t made = 0;
  // What to say of the last thing asked for, when it made no change.
  std::optional<std::string> note;

  friend bool operator==(const TrialChanges&, const TrialChanges&) = default;
};

// Shows a card over the shell being tried, with a way to keep it and one
// back. Answered once the user picks something or the card is gone.
struct CommandShowTrialCard {
  // The name of the one going back serves.
  std::string back_to;
  // What the card says of the changes made to the shell. Without it,
  // the card takes none.
  std::optional<TrialChanges> changes;
  // A card older than the last one shown or hidden is not shown.
  uint32_t revision = 0;
  // The tried shell's name, for a person to read.
  std::string trying;
  uint32_t version = 0;

  friend bool operator==(const CommandShowTrialCard&,
                         const CommandShowTrialCard&) = default;
};

// Takes down any card older than `revision`.
struct CommandHideTrialCard {
  uint32_t revision = 0;
  uint32_t version = 0;

  friend bool operator==(const CommandHideTrialCard&,
                         const CommandHideTrialCard&) = default;
};

struct CommandRunApp {
  std::optional<std::string> fragment;
  std::string module;
  std::string root;
  uint32_t version = 0;

  friend bool operator==(const CommandRunApp&, const CommandRunApp&) = default;
};

// What [`Request::OpenApp`] does when an app window with its id is open.
enum class AppReuse {
  kNew,
  kFocus,
  kNavigate,
};

struct CommandOpenUrl {
  std::optional<std::string> agent;
  std::optional<bool> app;
  std::optional<std::string> app_id;
  std::optional<std::string> profile;
  std::optional<AppReuse> reuse;
  std::string url;
  uint32_t version = 0;

  friend bool operator==(const CommandOpenUrl&,
                         const CommandOpenUrl&) = default;
};

struct CommandSitePermissions {
  uint32_t version = 0;

  friend bool operator==(const CommandSitePermissions&,
                         const CommandSitePermissions&) = default;
};

// A permission a site can be granted.
enum class Permission {
  kCamera,
  kMicrophone,
  kLocation,
  kNotifications,
  kClipboard,
  kMidi,
  kWindowManagement,
  kLocalFonts,
  kIdleDetection,
  kAutomaticDownloads,
};

// What a site gets when it asks. Setting a permission's default removes the
// site's own setting.
enum class Setting {
  kAsk,
  kAllow,
  kBlock,
};

struct CommandSetSitePermission {
  std::string origin;
  Permission permission;
  Setting setting;
  uint32_t version = 0;

  friend bool operator==(const CommandSetSitePermission&,
                         const CommandSetSitePermission&) = default;
};

struct CommandSitePrivacy {
  uint32_t version = 0;

  friend bool operator==(const CommandSitePrivacy&,
                         const CommandSitePrivacy&) = default;
};

// How a profile's pages block ads and trackers. See
// [`Protections::block_ads_and_trackers`].
enum class AdBlocking {
  kStandard,
  kStrict,
  kOff,
};

struct CommandSetSitePrivacyProtections {
  std::optional<std::optional<bool>> block_popups;
  std::optional<std::optional<bool>> hide_cookie_banners;
  std::optional<std::optional<bool>> hide_device_details;
  std::optional<std::optional<bool>> remove_tracking_from_links;

  friend bool operator==(const CommandSetSitePrivacyProtections&,
                         const CommandSetSitePrivacyProtections&) = default;
};

struct CommandSetSitePrivacy {
  std::optional<std::optional<AdBlocking>> block_ads_and_trackers;
  std::string profile;
  std::optional<CommandSetSitePrivacyProtections> protections;
  std::optional<std::vector<std::string>> show;
  std::string site;
  uint32_t version = 0;

  friend bool operator==(const CommandSetSitePrivacy&,
                         const CommandSetSitePrivacy&) = default;
};

struct CommandLoadUnpacked {
  std::string directory;
  uint32_t version = 0;

  friend bool operator==(const CommandLoadUnpacked&,
                         const CommandLoadUnpacked&) = default;
};

struct CommandUninstallExtension {
  std::string id;
  uint32_t version = 0;

  friend bool operator==(const CommandUninstallExtension&,
                         const CommandUninstallExtension&) = default;
};

struct CommandConfigExtensions {
  uint32_t version = 0;

  friend bool operator==(const CommandConfigExtensions&,
                         const CommandConfigExtensions&) = default;
};

struct CommandMediaDevices {
  uint32_t version = 0;

  friend bool operator==(const CommandMediaDevices&,
                         const CommandMediaDevices&) = default;
};

// Which list a device is in.
enum class MediaKind {
  kCamera,
  kMicrophone,
};

struct CommandSetMediaDevice {
  std::string id;
  MediaKind kind;
  uint32_t version = 0;

  friend bool operator==(const CommandSetMediaDevice&,
                         const CommandSetMediaDevice&) = default;
};

struct CommandExtensions {
  uint32_t version = 0;

  friend bool operator==(const CommandExtensions&,
                         const CommandExtensions&) = default;
};

struct CommandSetExtensionEnabled {
  bool enabled = false;
  std::string id;
  std::optional<std::string> profile;
  uint32_t version = 0;

  friend bool operator==(const CommandSetExtensionEnabled&,
                         const CommandSetExtensionEnabled&) = default;
};

struct CommandBrowserProfiles {
  uint32_t version = 0;

  friend bool operator==(const CommandBrowserProfiles&,
                         const CommandBrowserProfiles&) = default;
};

struct CommandPinBrowserSite {
  std::string profile;
  std::string site;
  uint32_t version = 0;

  friend bool operator==(const CommandPinBrowserSite&,
                         const CommandPinBrowserSite&) = default;
};

// [`SiteAccess`] other than a list of sites.
enum class SiteAccessMode {
  kOnClick,
  kAllSites,
};

// Which sites an extension runs on: a mode, or only the hosts listed (each
// also as `*.host` for its subdomains).
using SiteAccess = std::variant<SiteAccessMode, std::vector<std::string>>;

// One extension's chrome://extensions settings, in
// [`HostMessage::Extensions`]. Each is left as the user set it when absent,
// as is a command `commands` leaves out.
struct ExtensionSettings {
  // Keys for its commands, by command name, as Chrome spells them, such as
  // `"Ctrl+Shift+K"`; `""` for none.
  std::optional<base::flat_map<std::string, std::string>> commands;
  // Runs on `file://` pages.
  std::optional<bool> file_access;
  // Which sites it runs on.
  std::optional<SiteAccess> site_access;
  // May use `chrome.userScripts`.
  std::optional<bool> user_scripts;

  friend bool operator==(const ExtensionSettings&,
                         const ExtensionSettings&) = default;
};

struct CommandConfigureExtension {
  std::string id;
  ExtensionSettings settings;
  uint32_t version = 0;

  friend bool operator==(const CommandConfigureExtension&,
                         const CommandConfigureExtension&) = default;
};

struct CommandHistory {
  double end_time = 0;
  uint32_t max_results = 0;
  std::string text;
  uint32_t version = 0;

  friend bool operator==(const CommandHistory&,
                         const CommandHistory&) = default;
};

struct CommandVisits {
  std::string url;
  uint32_t version = 0;

  friend bool operator==(const CommandVisits&, const CommandVisits&) = default;
};

struct CommandDeleteHistory {
  uint32_t version = 0;
  std::vector<double> visits;

  friend bool operator==(const CommandDeleteHistory&,
                         const CommandDeleteHistory&) = default;
};

// A visit made in another browser.
struct ImportedVisit {
  double time = 0;
  std::string title;
  // Whether the user typed the address.
  bool typed = false;
  std::string url;

  friend bool operator==(const ImportedVisit&, const ImportedVisit&) = default;
};

struct CommandImportVisits {
  uint32_t version = 0;
  std::vector<ImportedVisit> visits;

  friend bool operator==(const CommandImportVisits&,
                         const CommandImportVisits&) = default;
};

struct CommandRemoveImportedVisits {
  uint32_t version = 0;

  friend bool operator==(const CommandRemoveImportedVisits&,
                         const CommandRemoveImportedVisits&) = default;
};

struct CommandClearBrowsingData {
  std::optional<std::vector<std::string>> origins;
  double since = 0;
  std::vector<std::string> types;
  uint32_t version = 0;

  friend bool operator==(const CommandClearBrowsingData&,
                         const CommandClearBrowsingData&) = default;
};

struct CommandSiteData {
  uint32_t version = 0;

  friend bool operator==(const CommandSiteData&,
                         const CommandSiteData&) = default;
};

struct CommandClearSiteData {
  std::string host;
  uint32_t version = 0;

  friend bool operator==(const CommandClearSiteData&,
                         const CommandClearSiteData&) = default;
};

struct CommandEngineFlags {
  uint32_t version = 0;

  friend bool operator==(const CommandEngineFlags&,
                         const CommandEngineFlags&) = default;
};

struct CommandSetEngineFlag {
  std::string flag;
  uint32_t option = 0;
  std::optional<std::string> text;
  uint32_t version = 0;

  friend bool operator==(const CommandSetEngineFlag&,
                         const CommandSetEngineFlag&) = default;
};

struct CommandResetEngineFlags {
  uint32_t version = 0;

  friend bool operator==(const CommandResetEngineFlags&,
                         const CommandResetEngineFlags&) = default;
};

struct CommandSetLogLevels {
  int32_t min_level = 0;
  uint32_t version = 0;
  std::string vmodule;

  friend bool operator==(const CommandSetLogLevels&,
                         const CommandSetLogLevels&) = default;
};

struct CommandDisableWhileTyping {
  std::optional<bool> enabled;
  uint32_t version = 0;

  friend bool operator==(const CommandDisableWhileTyping&,
                         const CommandDisableWhileTyping&) = default;
};

struct CommandDevtools {
  std::optional<std::string> agent;
  std::string method;
  std::optional<bool> only_shared;
  std::optional<base::Value> params;
  std::optional<std::string> site;
  uint32_t version = 0;
  std::string window;

  friend bool operator==(const CommandDevtools&,
                         const CommandDevtools&) = default;
};

struct CommandDebugPipe {
  std::string agent;
  std::optional<bool> shell;
  uint32_t version = 0;

  friend bool operator==(const CommandDebugPipe&,
                         const CommandDebugPipe&) = default;
};

struct CommandOpenDevtools {
  uint32_t version = 0;
  std::string window;

  friend bool operator==(const CommandOpenDevtools&,
                         const CommandOpenDevtools&) = default;
};

struct CommandBrowserWindows {
  uint32_t version = 0;

  friend bool operator==(const CommandBrowserWindows&,
                         const CommandBrowserWindows&) = default;
};

struct CommandPrivateAreas {
  uint32_t version = 0;

  friend bool operator==(const CommandPrivateAreas&,
                         const CommandPrivateAreas&) = default;
};

// A request to the engine, as `command_schema` names it.
//
// Field order matches the documented key order, so live lines are easy to
// compare against the docs.
// Which one its `type` names.
using Command = std::variant<
    CommandLoadShell,
    CommandShowTrialCard,
    CommandHideTrialCard,
    CommandRunApp,
    CommandOpenUrl,
    CommandSitePermissions,
    CommandSetSitePermission,
    CommandSitePrivacy,
    CommandSetSitePrivacy,
    CommandLoadUnpacked,
    CommandUninstallExtension,
    CommandConfigExtensions,
    CommandMediaDevices,
    CommandSetMediaDevice,
    CommandExtensions,
    CommandSetExtensionEnabled,
    CommandBrowserProfiles,
    CommandPinBrowserSite,
    CommandConfigureExtension,
    CommandHistory,
    CommandVisits,
    CommandDeleteHistory,
    CommandImportVisits,
    CommandRemoveImportedVisits,
    CommandClearBrowsingData,
    CommandSiteData,
    CommandClearSiteData,
    CommandEngineFlags,
    CommandSetEngineFlag,
    CommandResetEngineFlags,
    CommandSetLogLevels,
    CommandDisableWhileTyping,
    CommandDevtools,
    CommandDebugPipe,
    CommandOpenDevtools,
    CommandBrowserWindows,
    CommandPrivateAreas>;

// Each enum's value by its name on the wire.
std::string_view NameOf(AppReuse value);
std::string_view NameOf(Permission value);
std::string_view NameOf(Setting value);
std::string_view NameOf(AdBlocking value);
std::string_view NameOf(MediaKind value);
std::string_view NameOf(SiteAccessMode value);

// `line` as the Command its `type` names, or where and why it is not
// one. A `type` this engine does not read is an error too: ask
// ReadsCommand first.
base::expected<Command, std::string> ReadCommand(
    const base::DictValue& line);

// Whether `type` is a line ReadCommand reads.
bool ReadsCommand(std::string_view type);

// The `type` each line ReadCommand reads has, by its struct.
template <typename Line>
inline constexpr std::string_view kTypeOf = std::string_view();
template <>
inline constexpr std::string_view kTypeOf<CommandLoadShell> =
    "load_shell";
template <>
inline constexpr std::string_view kTypeOf<CommandShowTrialCard> =
    "show_trial_card";
template <>
inline constexpr std::string_view kTypeOf<CommandHideTrialCard> =
    "hide_trial_card";
template <>
inline constexpr std::string_view kTypeOf<CommandRunApp> =
    "run_app";
template <>
inline constexpr std::string_view kTypeOf<CommandOpenUrl> =
    "open_url";
template <>
inline constexpr std::string_view kTypeOf<CommandSitePermissions> =
    "site_permissions";
template <>
inline constexpr std::string_view kTypeOf<CommandSetSitePermission> =
    "set_site_permission";
template <>
inline constexpr std::string_view kTypeOf<CommandSitePrivacy> =
    "site_privacy";
template <>
inline constexpr std::string_view kTypeOf<CommandSetSitePrivacy> =
    "set_site_privacy";
template <>
inline constexpr std::string_view kTypeOf<CommandLoadUnpacked> =
    "load_unpacked";
template <>
inline constexpr std::string_view kTypeOf<CommandUninstallExtension> =
    "uninstall_extension";
template <>
inline constexpr std::string_view kTypeOf<CommandConfigExtensions> =
    "config_extensions";
template <>
inline constexpr std::string_view kTypeOf<CommandMediaDevices> =
    "media_devices";
template <>
inline constexpr std::string_view kTypeOf<CommandSetMediaDevice> =
    "set_media_device";
template <>
inline constexpr std::string_view kTypeOf<CommandExtensions> =
    "extensions";
template <>
inline constexpr std::string_view kTypeOf<CommandSetExtensionEnabled> =
    "set_extension_enabled";
template <>
inline constexpr std::string_view kTypeOf<CommandBrowserProfiles> =
    "browser_profiles";
template <>
inline constexpr std::string_view kTypeOf<CommandPinBrowserSite> =
    "pin_browser_site";
template <>
inline constexpr std::string_view kTypeOf<CommandConfigureExtension> =
    "configure_extension";
template <>
inline constexpr std::string_view kTypeOf<CommandHistory> =
    "history";
template <>
inline constexpr std::string_view kTypeOf<CommandVisits> =
    "visits";
template <>
inline constexpr std::string_view kTypeOf<CommandDeleteHistory> =
    "delete_history";
template <>
inline constexpr std::string_view kTypeOf<CommandImportVisits> =
    "import_visits";
template <>
inline constexpr std::string_view kTypeOf<CommandRemoveImportedVisits> =
    "remove_imported_visits";
template <>
inline constexpr std::string_view kTypeOf<CommandClearBrowsingData> =
    "clear_browsing_data";
template <>
inline constexpr std::string_view kTypeOf<CommandSiteData> =
    "site_data";
template <>
inline constexpr std::string_view kTypeOf<CommandClearSiteData> =
    "clear_site_data";
template <>
inline constexpr std::string_view kTypeOf<CommandEngineFlags> =
    "engine_flags";
template <>
inline constexpr std::string_view kTypeOf<CommandSetEngineFlag> =
    "set_engine_flag";
template <>
inline constexpr std::string_view kTypeOf<CommandResetEngineFlags> =
    "reset_engine_flags";
template <>
inline constexpr std::string_view kTypeOf<CommandSetLogLevels> =
    "set_log_levels";
template <>
inline constexpr std::string_view kTypeOf<CommandDisableWhileTyping> =
    "disable_while_typing";
template <>
inline constexpr std::string_view kTypeOf<CommandDevtools> =
    "devtools";
template <>
inline constexpr std::string_view kTypeOf<CommandDebugPipe> =
    "debug_pipe";
template <>
inline constexpr std::string_view kTypeOf<CommandOpenDevtools> =
    "open_devtools";
template <>
inline constexpr std::string_view kTypeOf<CommandBrowserWindows> =
    "browser_windows";
template <>
inline constexpr std::string_view kTypeOf<CommandPrivateAreas> =
    "private_areas";

}  // namespace domicile::command_wire

#endif  // COMPONENTS_DOMICILE_COMMON_COMMAND_LINES_H_
