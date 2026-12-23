// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT
//
// Generated from `platform/core/protocol/wire/protocol.schema.json` by
// `platform/sdk/core/codegen/generate-wire.ts`. Do not edit. Change
// `platform/core/protocol`, write its schema afresh (see `tests/schema.rs`
// there) and run `bun run generate` in `platform/sdk/core`.
//
// The lines the engine writes, as structs, and their writer to the JSON
// their reader reads. A type the compositor's lines hold too is
// `host_lines.h`'s.

#include "components/domicile/common/written_lines.h"

#include <cmath>
#include <type_traits>
#include <utility>

#include "base/check_op.h"
#include "base/notreached.h"
#include "base/numerics/safe_conversions.h"

namespace domicile::wire {

namespace {

template <typename T>
  requires std::is_same_v<T, std::string>
base::Value ValueOf(const T& value) {
  return base::Value(value);
}

template <typename T>
  requires std::is_same_v<T, bool>
base::Value ValueOf(T value) {
  return base::Value(value);
}

// base::Value holds a whole number that fits an int as one. A 64-bit one past
// that goes as a double, exact to 2^53, which the compositor reads with
// `whole_number`. A 32-bit one past it cannot go at all: serde refuses a
// double for a `u32`.
template <typename T>
  requires(std::is_integral_v<T> && !std::is_same_v<T, bool>)
base::Value ValueOf(T value) {
  if (base::IsValueInRangeForNumericType<int>(value)) {
    return base::Value(static_cast<int>(value));
  }
  CHECK_EQ(sizeof(T), 8u) << "domicile: " << value
                          << " is past what base::Value holds as a whole "
                             "number, and the compositor reads no double here";
  CHECK_LE(std::fabs(static_cast<double>(value)), std::ldexp(1.0, 53))
      << "domicile: " << value << " is past what a double holds exactly";
  return base::Value(static_cast<double>(value));
}

template <typename T>
  requires std::is_floating_point_v<T>
base::Value ValueOf(T value) {
  return base::Value(static_cast<double>(value));
}

template <typename T>
  requires std::is_enum_v<T>
base::Value ValueOf(T value) {
  return base::Value(NameOf(value));
}

template <typename T>
  requires std::is_same_v<T, base::Value>
base::Value ValueOf(const T& value) {
  return value.Clone();
}

template <typename T>
  requires std::is_same_v<T, base::DictValue>
base::Value ValueOf(const T& value) {
  return base::Value(value.Clone());
}

template <typename T>
base::Value ValueOf(const std::optional<T>& value);
template <typename T>
base::Value ValueOf(const std::vector<T>& value);
template <typename T, size_t N>
base::Value ValueOf(const std::array<T, N>& value);
template <typename T>
base::Value ValueOf(const base::flat_map<std::string, T>& value);

base::DictValue FieldsOf(const ShellPackage& value);
base::Value ValueOf(const ShellPackage& value);
base::DictValue FieldsOf(const ChromeLineHello& value);
base::DictValue FieldsOf(const ChromeLineAppHello& value);
base::DictValue FieldsOf(const ChromeLineSpawn& value);
base::DictValue FieldsOf(const CursorImage& value);
base::Value ValueOf(const CursorImage& value);
base::DictValue FieldsOf(const ChromeLineDeskCursor& value);
base::DictValue FieldsOf(const ChromeLineAgentInputReached& value);
base::DictValue FieldsOf(const ChromeLinePersonInAgentsWindow& value);
base::DictValue FieldsOf(const ChromeLineAnswerAgent& value);
base::DictValue FieldsOf(const ShellAnswerAgreed& value);
base::DictValue FieldsOf(const ShellAnswerDeclined& value);
base::DictValue FieldsOf(const ShellAnswerUnanswered& value);
base::DictValue FieldsOf(const ShellAnswer& value);
base::Value ValueOf(const ShellAnswer& value);
base::DictValue FieldsOf(const ChromeLineAnswerAboutShell& value);
base::DictValue FieldsOf(const Surrounding& value);
base::Value ValueOf(const Surrounding& value);
base::DictValue FieldsOf(const TextField& value);
base::Value ValueOf(const TextField& value);
base::DictValue FieldsOf(const ChromeLineTextInput& value);
base::DictValue FieldsOf(const ChromeLineKeyForInputMethod& value);
base::DictValue FieldsOf(const ChromeLineLockAndAnswer& value);
base::DictValue FieldsOf(const HostLineAppClosed& value);

template <typename T>
base::Value ValueOf(const std::optional<T>& value) {
  return value ? ValueOf(*value) : base::Value();
}

template <typename T>
base::Value ValueOf(const std::vector<T>& value) {
  base::ListValue list;
  for (const T& item : value) {
    list.Append(ValueOf(item));
  }
  return base::Value(std::move(list));
}

template <typename T, size_t N>
base::Value ValueOf(const std::array<T, N>& value) {
  base::ListValue list;
  for (const T& item : value) {
    list.Append(ValueOf(item));
  }
  return base::Value(std::move(list));
}

template <typename T>
base::Value ValueOf(const base::flat_map<std::string, T>& value) {
  base::DictValue dict;
  for (const auto& [key, entry] : value) {
    dict.Set(key, ValueOf(entry));
  }
  return base::Value(std::move(dict));
}

std::string_view TagOf(const ShellAnswerAgreed&) {
  return "agreed";
}

std::string_view TagOf(const ShellAnswerDeclined&) {
  return "declined";
}

std::string_view TagOf(const ShellAnswerUnanswered&) {
  return "unanswered";
}

base::DictValue FieldsOf(const ShellPackage& value) {
  base::DictValue dict;
  if (value.permissions) {
    dict.Set("permissions", ValueOf(*value.permissions));
  }
  if (value.reasons) {
    dict.Set("reasons", ValueOf(*value.reasons));
  }
  dict.Set("spec", ValueOf(value.spec));
  return dict;
}

base::Value ValueOf(const ShellPackage& value) {
  return base::Value(FieldsOf(value));
}

base::DictValue FieldsOf(const ChromeLineHello& value) {
  base::DictValue dict;
  dict.Set("checked", ValueOf(value.checked));
  dict.Set("protocol_version", ValueOf(value.protocol_version));
  if (value.shell) {
    dict.Set("shell", ValueOf(*value.shell));
  }
  return dict;
}

base::DictValue FieldsOf(const ChromeLineAppHello& value) {
  base::DictValue dict;
  dict.Set("protocol_version", ValueOf(value.protocol_version));
  return dict;
}

base::DictValue FieldsOf(const ChromeLineSpawn& value) {
  base::DictValue dict;
  dict.Set("command", ValueOf(value.command));
  if (value.from) {
    dict.Set("from", ValueOf(*value.from));
  }
  return dict;
}

base::DictValue FieldsOf(const CursorImage& value) {
  base::DictValue dict;
  dict.Set("bgra", ValueOf(value.bgra));
  dict.Set("hotspot", ValueOf(value.hotspot));
  dict.Set("scale", ValueOf(value.scale));
  dict.Set("size", ValueOf(value.size));
  return dict;
}

base::Value ValueOf(const CursorImage& value) {
  return base::Value(FieldsOf(value));
}

base::DictValue FieldsOf(const ChromeLineDeskCursor& value) {
  base::DictValue dict;
  if (value.image) {
    dict.Set("image", ValueOf(*value.image));
  }
  return dict;
}

base::DictValue FieldsOf(const ChromeLineAgentInputReached& value) {
  base::DictValue dict;
  if (value.refused) {
    dict.Set("refused", ValueOf(*value.refused));
  }
  dict.Set("serial", ValueOf(value.serial));
  if (value.window) {
    dict.Set("window", ValueOf(*value.window));
  }
  return dict;
}

base::DictValue FieldsOf(const ChromeLinePersonInAgentsWindow& value) {
  base::DictValue dict;
  dict.Set("keyboard", ValueOf(value.keyboard));
  dict.Set("seat", ValueOf(value.seat));
  dict.Set("window", ValueOf(value.window));
  return dict;
}

base::DictValue FieldsOf(const ChromeLineAnswerAgent& value) {
  base::DictValue dict;
  dict.Set("hand_over", ValueOf(value.hand_over));
  dict.Set("seat", ValueOf(value.seat));
  dict.Set("window", ValueOf(value.window));
  return dict;
}

base::DictValue FieldsOf(const ShellAnswerAgreed& value) {
  base::DictValue dict;
  dict.Set("allowed", ValueOf(value.allowed));
  return dict;
}

base::DictValue FieldsOf(const ShellAnswerDeclined& value) {
  (void)value;
  base::DictValue dict;
  return dict;
}

base::DictValue FieldsOf(const ShellAnswerUnanswered& value) {
  (void)value;
  base::DictValue dict;
  return dict;
}

base::DictValue FieldsOf(const ShellAnswer& value) {
  return std::visit(
      [](const auto& held) {
        base::DictValue dict = FieldsOf(held);
        dict.Set("kind", TagOf(held));
        return dict;
      },
      value);
}

base::Value ValueOf(const ShellAnswer& value) {
  return base::Value(FieldsOf(value));
}

base::DictValue FieldsOf(const ChromeLineAnswerAboutShell& value) {
  base::DictValue dict;
  dict.Set("answer", ValueOf(value.answer));
  dict.Set("id", ValueOf(value.id));
  return dict;
}

base::DictValue FieldsOf(const Surrounding& value) {
  base::DictValue dict;
  dict.Set("anchor", ValueOf(value.anchor));
  dict.Set("cursor", ValueOf(value.cursor));
  dict.Set("text", ValueOf(value.text));
  return dict;
}

base::Value ValueOf(const Surrounding& value) {
  return base::Value(FieldsOf(value));
}

base::DictValue FieldsOf(const TextField& value) {
  base::DictValue dict;
  if (value.cursor) {
    dict.Set("cursor", ValueOf(*value.cursor));
  }
  dict.Set("enabled", ValueOf(value.enabled));
  dict.Set("hint", ValueOf(value.hint));
  dict.Set("purpose", ValueOf(value.purpose));
  if (value.surrounding) {
    dict.Set("surrounding", ValueOf(*value.surrounding));
  }
  return dict;
}

base::Value ValueOf(const TextField& value) {
  return base::Value(FieldsOf(value));
}

base::DictValue FieldsOf(const ChromeLineTextInput& value) {
  base::DictValue dict;
  dict.Set("field", ValueOf(value.field));
  return dict;
}

base::DictValue FieldsOf(const ChromeLineKeyForInputMethod& value) {
  base::DictValue dict;
  dict.Set("keycode", ValueOf(value.keycode));
  dict.Set("pressed", ValueOf(value.pressed));
  return dict;
}

base::DictValue FieldsOf(const ChromeLineLockAndAnswer& value) {
  base::DictValue dict;
  dict.Set("ask", ValueOf(value.ask));
  return dict;
}

base::DictValue FieldsOf(const HostLineAppClosed& value) {
  base::DictValue dict;
  dict.Set("app_id", ValueOf(value.app_id));
  return dict;
}

}  // namespace

base::DictValue WriteLine(const ChromeLineHello& line) {
  base::DictValue dict = FieldsOf(line);
  dict.Set("type", "hello");
  return dict;
}

base::DictValue WriteLine(const ChromeLineAppHello& line) {
  base::DictValue dict = FieldsOf(line);
  dict.Set("type", "app_hello");
  return dict;
}

base::DictValue WriteLine(const ChromeLineSpawn& line) {
  base::DictValue dict = FieldsOf(line);
  dict.Set("type", "spawn");
  return dict;
}

base::DictValue WriteLine(const ChromeLineDeskCursor& line) {
  base::DictValue dict = FieldsOf(line);
  dict.Set("type", "desk_cursor");
  return dict;
}

base::DictValue WriteLine(const ChromeLineAgentInputReached& line) {
  base::DictValue dict = FieldsOf(line);
  dict.Set("type", "agent_input_reached");
  return dict;
}

base::DictValue WriteLine(const ChromeLinePersonInAgentsWindow& line) {
  base::DictValue dict = FieldsOf(line);
  dict.Set("type", "person_in_agents_window");
  return dict;
}

base::DictValue WriteLine(const ChromeLineAnswerAgent& line) {
  base::DictValue dict = FieldsOf(line);
  dict.Set("type", "answer_agent");
  return dict;
}

base::DictValue WriteLine(const ChromeLineAnswerAboutShell& line) {
  base::DictValue dict = FieldsOf(line);
  dict.Set("type", "answer_about_shell");
  return dict;
}

base::DictValue WriteLine(const ChromeLineTextInput& line) {
  base::DictValue dict = FieldsOf(line);
  dict.Set("type", "text_input");
  return dict;
}

base::DictValue WriteLine(const ChromeLineKeyForInputMethod& line) {
  base::DictValue dict = FieldsOf(line);
  dict.Set("type", "key_for_input_method");
  return dict;
}

base::DictValue WriteLine(const ChromeLineLockAndAnswer& line) {
  base::DictValue dict = FieldsOf(line);
  dict.Set("type", "lock_and_answer");
  return dict;
}

base::DictValue WriteLine(const HostLineAppClosed& line) {
  base::DictValue dict = FieldsOf(line);
  dict.Set("type", "app_closed");
  return dict;
}

std::string_view NameOf(Permission value) {
  switch (value) {
    case Permission::kBattery:
      return "battery";
    case Permission::kBrightness:
      return "brightness";
    case Permission::kSound:
      return "sound";
    case Permission::kBluetooth:
      return "bluetooth";
    case Permission::kNetwork:
      return "network";
    case Permission::kCommands:
      return "commands";
    case Permission::kApps:
      return "apps";
    case Permission::kCasting:
      return "casting";
    case Permission::kKeepAwake:
      return "keep-awake";
    case Permission::kNotify:
      return "notify";
    case Permission::kWebPages:
      return "web-pages";
    case Permission::kMenus:
      return "menus";
    case Permission::kIconTheme:
      return "icon-theme";
    case Permission::kMedia:
      return "media";
    case Permission::kHardware:
      return "hardware";
    case Permission::kDisplays:
      return "displays";
    case Permission::kLinks:
      return "links";
    case Permission::kSearchFiles:
      return "search-files";
    case Permission::kClipboardHistory:
      return "clipboard-history";
    case Permission::kNotificationCenter:
      return "notification-center";
    case Permission::kAppRequests:
      return "app-requests";
    case Permission::kAgents:
      return "agents";
    case Permission::kScreen:
      return "screen";
    case Permission::kScreenKeyboard:
      return "screen-keyboard";
    case Permission::kDictation:
      return "dictation";
    case Permission::kFillLogins:
      return "fill-logins";
    case Permission::kBrowser:
      return "browser";
    case Permission::kReadPages:
      return "read-pages";
    case Permission::kSignedInPages:
      return "signed-in-pages";
    case Permission::kExtensions:
      return "extensions";
    case Permission::kDownloads:
      return "downloads";
    case Permission::kPlainKeys:
      return "plain-keys";
    case Permission::kFiles:
      return "files";
    case Permission::kPrograms:
      return "programs";
    case Permission::kDbus:
      return "dbus";
  }
  NOTREACHED();
}

std::optional<Permission> PermissionNamed(std::string_view name) {
  if (name == "battery") {
    return Permission::kBattery;
  }
  if (name == "brightness") {
    return Permission::kBrightness;
  }
  if (name == "sound") {
    return Permission::kSound;
  }
  if (name == "bluetooth") {
    return Permission::kBluetooth;
  }
  if (name == "network") {
    return Permission::kNetwork;
  }
  if (name == "commands") {
    return Permission::kCommands;
  }
  if (name == "apps") {
    return Permission::kApps;
  }
  if (name == "casting") {
    return Permission::kCasting;
  }
  if (name == "keep-awake") {
    return Permission::kKeepAwake;
  }
  if (name == "notify") {
    return Permission::kNotify;
  }
  if (name == "web-pages") {
    return Permission::kWebPages;
  }
  if (name == "menus") {
    return Permission::kMenus;
  }
  if (name == "icon-theme") {
    return Permission::kIconTheme;
  }
  if (name == "media") {
    return Permission::kMedia;
  }
  if (name == "hardware") {
    return Permission::kHardware;
  }
  if (name == "displays") {
    return Permission::kDisplays;
  }
  if (name == "links") {
    return Permission::kLinks;
  }
  if (name == "search-files") {
    return Permission::kSearchFiles;
  }
  if (name == "clipboard-history") {
    return Permission::kClipboardHistory;
  }
  if (name == "notification-center") {
    return Permission::kNotificationCenter;
  }
  if (name == "app-requests") {
    return Permission::kAppRequests;
  }
  if (name == "agents") {
    return Permission::kAgents;
  }
  if (name == "screen") {
    return Permission::kScreen;
  }
  if (name == "screen-keyboard") {
    return Permission::kScreenKeyboard;
  }
  if (name == "fill-logins") {
    return Permission::kFillLogins;
  }
  if (name == "browser") {
    return Permission::kBrowser;
  }
  if (name == "read-pages") {
    return Permission::kReadPages;
  }
  if (name == "signed-in-pages") {
    return Permission::kSignedInPages;
  }
  if (name == "extensions") {
    return Permission::kExtensions;
  }
  if (name == "downloads") {
    return Permission::kDownloads;
  }
  if (name == "plain-keys") {
    return Permission::kPlainKeys;
  }
  if (name == "files") {
    return Permission::kFiles;
  }
  if (name == "programs") {
    return Permission::kPrograms;
  }
  if (name == "dbus") {
    return Permission::kDbus;
  }
  return std::nullopt;
}

}  // namespace domicile::wire
