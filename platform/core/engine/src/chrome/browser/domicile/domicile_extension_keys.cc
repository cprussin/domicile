// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_extension_keys.h"

#include <algorithm>
#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "base/check.h"
#include "base/logging.h"
#include "base/memory/scoped_refptr.h"
#include "base/strings/strcat.h"
#include "base/strings/utf_string_conversions.h"
#include "chrome/browser/domicile/domicile_extension_menus.h"
#include "chrome/browser/domicile/domicile_extension_tray.h"
#include "chrome/browser/extensions/commands/command_service.h"
#include "chrome/browser/profiles/profile.h"
#include "extensions/browser/extension_registry.h"
#include "extensions/common/command.h"
#include "extensions/common/extension.h"
#include "ui/base/accelerators/accelerator.h"
#include "ui/base/accelerators/command.h"
#include "ui/events/keycodes/keyboard_codes.h"

namespace domicile {
namespace {

using extensions::Command;
using extensions::CommandService;
using extensions::Extension;
using extensions::ExtensionRegistry;

constexpr char kTheDesktop[] = "the desktop";

bool IsBound(const ui::Accelerator& keys) {
  return keys.key_code() != ui::VKEY_UNKNOWN;
}

// `extension`'s command `name` as its manifest declares it, or null.
const ui::Command* Declared(const Extension& extension,
                            const std::string& name) {
  const std::vector<const ui::Command*> declared =
      DeclaredCommandsOf(extension);
  const auto found =
      std::ranges::find(declared, name, &ui::Command::command_name);
  return found == declared.end() ? nullptr : *found;
}

// `keys`, or those `command` suggests, as ui::Command spells them.
std::string Spelled(const ui::Command& command,
                    const std::optional<std::string>& keys) {
  return keys.has_value()
             ? *keys
             : ui::Command::AcceleratorToString(command.accelerator());
}

// Which command of `profile`, other than `extension`'s `name`, holds `keys`,
// as a person would name it. Nothing if none.
//
// Media keys go to every command that asks for them. A global command's keys
// run nothing on a desk, so they are free to take.
std::optional<std::string> HolderOf(Profile& profile,
                                    const Extension& extension,
                                    const std::string& name,
                                    const ui::Accelerator& keys) {
  if (!IsBound(keys) || keys.IsMediaKey()) {
    return std::nullopt;
  }
  const CommandService& service = *CommandService::Get(&profile);
  for (const scoped_refptr<const Extension>& other :
       ExtensionRegistry::Get(&profile)->GenerateInstalledExtensionsSet()) {
    for (const ui::Command* command : DeclaredCommandsOf(*other)) {
      const Command bound =
          service.FindCommandByName(other->id(), command->command_name());
      if ((other->id() == extension.id() && command->command_name() == name) ||
          bound.accelerator() != keys || bound.global()) {
        continue;
      }
      return command->description().empty()
                 ? other->name()
                 : base::StrCat({other->name(), ": ",
                                 base::UTF16ToUTF8(command->description())});
    }
  }
  return std::nullopt;
}

// Why `extension`'s `name` cannot have `keys`, whatever the shell keeps.
std::optional<std::string> WhyNot(Profile& profile,
                                  const Extension& extension,
                                  const std::string& name,
                                  const std::optional<std::string>& keys) {
  const ui::Command* command = Declared(extension, name);
  if (command == nullptr) {
    return base::StrCat({extension.name(), " has no command ", name});
  }
  const std::string spelled = Spelled(*command, keys);
  if (spelled.empty()) {
    return std::nullopt;
  }
  const ui::Accelerator accelerator =
      Command::StringToAccelerator(spelled, name);
  if (!IsBound(accelerator)) {
    return base::StrCat({spelled, " is not keys Chrome can give ", name});
  }
  if (const std::optional<std::string> holder =
          HolderOf(profile, extension, name, accelerator)) {
    return base::StrCat({spelled, " is taken by ", *holder});
  }
  return std::nullopt;
}

// Binds `name` of extension `id` to `keys`, empty for none, taking them from
// any command that holds them.
void Bind(CommandService& service,
          const std::string& id,
          const std::string& name,
          const std::string& keys,
          bool global) {
  const Command bound = service.FindCommandByName(id, name);
  if (IsBound(bound.accelerator()) && bound.global() == global &&
      bound.accelerator() == Command::StringToAccelerator(keys, name)) {
    return;
  }
  // For no keys too, which marks them as chosen: Chrome would otherwise give
  // the command its suggested ones back at the next load.
  service.UpdateKeybindingPrefs(id, name, keys);
  service.SetScope(id, name, global);
}

void SetOne(Profile& profile,
            const Extension& extension,
            const std::string& name,
            const std::optional<std::string>& keys) {
  const ui::Command* command = Declared(extension, name);
  CHECK(command);
  // Keys someone gives run the command in pages. Chrome's global scope runs
  // nothing on a desk, so only the manifest's own keys keep it.
  Bind(*CommandService::Get(&profile), extension.id(), name,
       Spelled(*command, keys), !keys.has_value() && command->global());
}

}  // namespace

std::optional<std::string> WhyNotKeys(Profile& profile,
                                      const Extension& extension,
                                      const CommandKeys& keys) {
  std::vector<ui::Accelerator> given;
  for (const auto& [name, wanted] : keys) {
    if (const std::optional<std::string> why =
            WhyNot(profile, extension, name, wanted)) {
      return why;
    }
    const std::string spelled = Spelled(*Declared(extension, name), wanted);
    if (spelled.empty()) {
      continue;
    }
    const ui::Accelerator accelerator =
        Command::StringToAccelerator(spelled, name);
    if (IsReservedByShell(&profile, accelerator)) {
      return base::StrCat({spelled, " is taken by ", kTheDesktop});
    }
    if (!accelerator.IsMediaKey() &&
        std::ranges::contains(given, accelerator)) {
      return base::StrCat({spelled, " is for more than one command"});
    }
    given.push_back(accelerator);
  }
  return std::nullopt;
}

void SetKeys(Profile& profile,
             const Extension& extension,
             const CommandKeys& keys) {
  for (const auto& [name, wanted] : keys) {
    SetOne(profile, extension, name, wanted);
  }
}

void ApplyConfigKeys(Profile& profile,
                     const std::map<std::string, CommandKeys>& keys) {
  const ExtensionRegistry& registry = *ExtensionRegistry::Get(&profile);
  CommandService& service = *CommandService::Get(&profile);
  for (const auto& [id, commands] : keys) {
    const Extension* extension = registry.GetInstalledExtension(id);
    if (extension == nullptr) {
      continue;
    }
    for (const auto& [name, wanted] : commands) {
      const ui::Command* command = Declared(*extension, name);
      const Command bound = service.FindCommandByName(id, name);
      if (command != nullptr && IsBound(bound.accelerator()) &&
          bound.accelerator() !=
              Command::StringToAccelerator(Spelled(*command, wanted), name)) {
        service.RemoveKeybindingPrefs(id, name);
      }
    }
  }
  for (const auto& [id, commands] : keys) {
    const Extension* extension = registry.GetInstalledExtension(id);
    if (extension == nullptr) {
      continue;
    }
    for (const auto& [name, wanted] : commands) {
      if (const std::optional<std::string> why =
              WhyNot(profile, *extension, name, wanted)) {
        LOG(ERROR) << "domicile: command " << name << " of extension " << id
                   << " has no keys: "
                   << (wanted.has_value()
                           ? "the desk's config gives it some, and "
                           : "the desk's config no longer does, and ")
                   << *why << ".";
      } else {
        SetOne(profile, *extension, name, wanted);
      }
    }
  }
}

void TakeUpKeys(Profile& profile, const Extension& extension, Profile& from) {
  const Extension* there =
      ExtensionRegistry::Get(&from)->GetInstalledExtension(extension.id());
  if (there == nullptr) {
    return;
  }
  const CommandService& theirs = *CommandService::Get(&from);
  CommandService& ours = *CommandService::Get(&profile);
  for (const ui::Command* command : DeclaredCommandsOf(extension)) {
    const std::string& name = command->command_name();
    // A version apart may have other commands.
    if (Declared(*there, name) == nullptr) {
      continue;
    }
    const Command wanted = theirs.FindCommandByName(extension.id(), name);
    const Command bound = ours.FindCommandByName(extension.id(), name);
    if (wanted.accelerator() != bound.accelerator() ||
        wanted.global() != bound.global()) {
      Bind(ours, extension.id(), name,
           ui::Command::AcceleratorToString(wanted.accelerator()),
           wanted.global());
    }
  }
}

std::vector<ListedCommand> ListCommands(Profile& profile,
                                        const Extension& extension,
                                        const CommandKeys& configured) {
  const CommandService& service = *CommandService::Get(&profile);
  std::vector<ListedCommand> listed;
  for (const ui::Command* command : DeclaredCommandsOf(extension)) {
    const std::string& name = command->command_name();
    ListedCommand entry;
    entry.name = name;
    entry.description = base::UTF16ToUTF8(command->description());
    const Command bound = service.FindCommandByName(extension.id(), name);
    if (IsBound(bound.accelerator()) && !bound.global()) {
      const std::string keys =
          ui::Command::AcceleratorToString(bound.accelerator());
      if (IsReservedByShell(&profile, bound.accelerator())) {
        entry.blocked_keys = keys;
        entry.holder = kTheDesktop;
      } else {
        entry.keys = keys;
      }
    }
    const auto wanted = configured.find(name);
    if (wanted != configured.end() && wanted->second.has_value() &&
        !wanted->second->empty()) {
      if (std::optional<std::string> holder =
              HolderOf(profile, extension, name,
                       Command::StringToAccelerator(*wanted->second, name))) {
        entry.blocked_keys = *wanted->second;
        entry.holder = *std::move(holder);
      }
    }
    listed.push_back(std::move(entry));
  }
  return listed;
}

}  // namespace domicile
