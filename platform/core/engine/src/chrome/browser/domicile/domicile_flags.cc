// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_flags.h"

#include <algorithm>
#include <iterator>
#include <set>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/base_switches.h"
#include "base/check.h"
#include "base/check_deref.h"
#include "base/command_line.h"
#include "base/feature_list.h"
#include "base/no_destructor.h"
#include "base/strings/strcat.h"
#include "base/strings/string_util.h"
#include "base/strings/utf_string_conversions.h"
#include "base/values.h"
#include "chrome/browser/about_flags.h"
#include "chrome/browser/browser_process.h"
#include "components/domicile/browser/engine_flags.h"
#include "components/webui/flags/feature_entry.h"
#include "components/webui/flags/flags_state.h"
#include "components/webui/flags/flags_ui_switches.h"
#include "components/webui/flags/pref_service_flags_storage.h"

namespace domicile {
namespace {

using command_wire::EngineFlag;
using command_wire::FlagReason;
using command_wire::FlagUnavailable;
using flags_ui::FeatureEntry;

// What the engine started with.
struct RunningFlags {
  // As Local State holds them: a flag's id, or `<id>@<option>`.
  std::set<std::string> chosen;
  // The text of each flag that takes some, by its id.
  base::DictValue texts;
  bool noted = false;
};

RunningFlags& Running() {
  static base::NoDestructor<RunningFlags> running;
  return *running;
}

flags_ui::PrefServiceFlagsStorage Storage() {
  return flags_ui::PrefServiceFlagsStorage(g_browser_process->local_state());
}

bool StartedWithoutFlags() {
  return base::CommandLine::ForCurrentProcess()->HasSwitch(
      ::switches::kNoExperiments);
}

bool TakesText(const FeatureEntry& entry) {
  return entry.type == FeatureEntry::ORIGIN_LIST_VALUE ||
         entry.type == FeatureEntry::STRING_VALUE;
}

// Whether `entry` is on or off, with no list of options in Chromium.
bool IsOnOrOff(const FeatureEntry& entry) {
  return TakesText(entry) || entry.type == FeatureEntry::SINGLE_VALUE ||
         entry.type == FeatureEntry::SINGLE_DISABLE_VALUE;
}

bool IsFeature(const FeatureEntry& entry) {
  return entry.type == FeatureEntry::FEATURE_VALUE ||
         entry.type == FeatureEntry::FEATURE_WITH_PARAMS_VALUE;
}

// What `entry` can be set to, its default first.
std::vector<std::string> OptionsOf(const FeatureEntry& entry) {
  if (entry.type == FeatureEntry::SINGLE_DISABLE_VALUE) {
    return {"Default", "Disabled"};
  }
  if (IsOnOrOff(entry)) {
    return {"Default", "Enabled"};
  }
  std::vector<std::string> options;
  for (int i = 0; i < entry.NumOptions(); ++i) {
    options.push_back(base::UTF16ToUTF8(entry.DescriptionForOption(i)));
  }
  return options;
}

// The option of `entry` that `chosen`, as Local State holds it, has.
uint32_t OptionIn(const FeatureEntry& entry,
                  const std::set<std::string>& chosen) {
  if (IsOnOrOff(entry)) {
    return chosen.contains(entry.internal_name) ? 1 : 0;
  }
  for (int i = 1; i < entry.NumOptions(); ++i) {
    if (chosen.contains(entry.NameForOption(i))) {
      return static_cast<uint32_t>(i);
    }
  }
  return 0;
}

// The engine's switches without those its flags added.
base::CommandLine::SwitchMap SwitchesWithoutFlags() {
  base::CommandLine::SwitchMap switches =
      base::CommandLine::ForCurrentProcess()->GetSwitches();
  about_flags::RemoveFlagsSwitches(&switches);
  return switches;
}

// The --enable-features or --disable-features in `switches` that names one of
// `features`, or nullopt.
std::optional<std::string> ListThatNames(
    const std::vector<std::string>& features,
    const base::CommandLine::SwitchMap& switches) {
  for (const char* list :
       {::switches::kEnableFeatures, ::switches::kDisableFeatures}) {
    const auto found = switches.find(list);
    if (found == switches.end()) {
      continue;
    }
    for (const std::string& named : FeaturesNamedIn(found->second)) {
      if (std::ranges::contains(features, named)) {
        return base::StrCat({"--", list, "=", named});
      }
    }
  }
  return std::nullopt;
}

// The switch in `switches` that sets what `entry` does, such as
// `--disable-features=Foo`, or nullopt.
std::optional<std::string> SwitchThatSets(
    const FeatureEntry& entry,
    const base::CommandLine::SwitchMap& switches) {
  if (IsFeature(entry)) {
    return ListThatNames({entry.feature.feature->name}, switches);
  }
  std::vector<std::string> features;
  std::vector<std::string> names;
  const auto add = [&](const char* name, const char* value) {
    // The launcher always passes a feature list, so one counts only when it
    // names a feature of this flag.
    if (name == std::string_view(::switches::kEnableFeatures) ||
        name == std::string_view(::switches::kDisableFeatures)) {
      std::ranges::move(FeaturesNamedIn(value), std::back_inserter(features));
    } else if (*name != '\0') {
      names.emplace_back(name);
    }
  };
  if (entry.type == FeatureEntry::MULTI_VALUE) {
    for (const FeatureEntry::Choice& choice : entry.choices) {
      add(choice.command_line_switch, choice.command_line_value);
    }
  } else {
    for (const char* name : {entry.switches.command_line_switch,
                             entry.switches.disable_command_line_switch}) {
      if (name != nullptr) {
        add(name, "");
      }
    }
  }
  for (const std::string& name : names) {
    if (switches.contains(name)) {
      return base::StrCat({"--", name});
    }
  }
  return ListThatNames(features, switches);
}

// Why `entry` can't be changed, or nullopt if it can.
std::optional<FlagUnavailable> WhyUnavailable(
    const FeatureEntry& entry,
    const base::DictValue& listed,
    bool supported,
    const base::CommandLine::SwitchMap& switches) {
  if (!supported) {
    std::vector<std::string> platforms;
    for (const base::Value& platform :
         CHECK_DEREF(listed.FindList("supported_platforms"))) {
      platforms.push_back(platform.GetString());
    }
    return FlagUnavailable{.detail = base::JoinString(platforms, ", "),
                           .reason = FlagReason::kPlatform};
  }
  if (const std::optional<FlagUnavailable> locked =
          WhyFlagIsLocked(entry.internal_name)) {
    return locked;
  }
  if (const std::optional<std::string> set = SwitchThatSets(entry, switches)) {
    return FlagUnavailable{.detail = *set, .reason = FlagReason::kCommandLine};
  }
  return std::nullopt;
}

// `entry`'s text in `texts`, "" for none.
std::string TextIn(const FeatureEntry& entry, const base::DictValue& texts) {
  const std::string* text = texts.FindString(entry.internal_name);
  return text == nullptr ? std::string() : *text;
}

}  // namespace

void NoteRunningEngineFlags() {
  RunningFlags& running = Running();
  CHECK(!running.noted);
  running.noted = true;
  if (!StartedWithoutFlags()) {
    const flags_ui::PrefServiceFlagsStorage storage = Storage();
    running.chosen = storage.GetFlags();
    running.texts = storage.GetCustomizedFlags();
  }
}

command_wire::EngineFlags ListEngineFlags() {
  const RunningFlags& running = Running();
  CHECK(running.noted);
  flags_ui::PrefServiceFlagsStorage storage = Storage();
  base::ListValue supported;
  base::ListValue unsupported;
  about_flags::GetFlagFeatureEntries(&storage, flags_ui::kOwnerAccessToFlags,
                                     supported, unsupported);
  const std::set<std::string> chosen = storage.GetFlags();
  const base::DictValue texts = storage.GetCustomizedFlags();
  const base::CommandLine::SwitchMap switches = SwitchesWithoutFlags();
  const flags_ui::FlagsState& state =
      CHECK_DEREF(about_flags::GetCurrentFlagsState());

  command_wire::EngineFlags list;
  list.left_out = StartedWithoutFlags();
  const auto add = [&](const base::ListValue& entries, bool is_supported) {
    for (const base::Value& value : entries) {
      const base::DictValue& listed = value.GetDict();
      const FeatureEntry& entry = CHECK_DEREF(state.FindFeatureEntryByName(
          CHECK_DEREF(listed.FindString("internal_name"))));
      EngineFlag flag;
      flag.id = entry.internal_name;
      flag.name = entry.visible_name;
      flag.description = entry.visible_description;
      flag.options = OptionsOf(entry);
      flag.chosen = OptionIn(entry, chosen);
      flag.running = OptionIn(entry, running.chosen);
      if (IsFeature(entry)) {
        flag.on = base::FeatureList::IsEnabled(*entry.feature.feature);
      }
      if (TakesText(entry)) {
        flag.text = TextIn(entry, texts);
        flag.running_text = TextIn(entry, running.texts);
      }
      flag.unavailable = WhyUnavailable(entry, listed, is_supported, switches);
      list.flags.push_back(std::move(flag));
    }
  };
  add(supported, /*is_supported=*/true);
  add(unsupported, /*is_supported=*/false);
  return list;
}

base::expected<void, std::string> SetEngineFlag(
    const std::string& id,
    uint32_t option,
    const std::optional<std::string>& text) {
  const command_wire::EngineFlags list = ListEngineFlags();
  const auto flag = std::ranges::find(list.flags, id, &EngineFlag::id);
  if (flag == list.flags.end()) {
    return base::unexpected(base::StrCat({"no flag ", id}));
  }
  if (std::optional<std::string> refused =
          WhyFlagIsRefused(*flag, option, text)) {
    return base::unexpected(*std::move(refused));
  }

  const FeatureEntry& entry = CHECK_DEREF(
      about_flags::GetCurrentFlagsState()->FindFeatureEntryByName(id));
  flags_ui::PrefServiceFlagsStorage storage = Storage();
  if (text && entry.type == FeatureEntry::ORIGIN_LIST_VALUE) {
    about_flags::SetOriginListFlag(id, *text, &storage);
  } else if (text && entry.type == FeatureEntry::STRING_VALUE) {
    about_flags::SetStringFlag(id, *text, &storage);
  }
  if (IsOnOrOff(entry)) {
    // Chromium counts a switch that turns something off as enabled while it
    // isn't passed.
    const bool is_default = option == 0;
    about_flags::SetFeatureEntryEnabled(
        &storage, id,
        entry.type == FeatureEntry::SINGLE_DISABLE_VALUE ? is_default
                                                         : !is_default);
  } else {
    about_flags::SetFeatureEntryEnabled(
        &storage, entry.NameForOption(static_cast<int>(option)), true);
  }
  // At once, so a restart that kills the engine still has it.
  storage.CommitPendingWrites();
  return base::ok();
}

void ResetEngineFlags() {
  flags_ui::PrefServiceFlagsStorage storage = Storage();
  about_flags::ResetAllFlags(&storage);
  storage.CommitPendingWrites();
}

}  // namespace domicile
