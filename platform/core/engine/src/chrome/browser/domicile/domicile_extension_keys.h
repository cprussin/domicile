// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_EXTENSION_KEYS_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_EXTENSION_KEYS_H_

#include <map>
#include <optional>
#include <string>
#include <vector>

#include "components/domicile/browser/command_protocol.h"

class Profile;

namespace extensions {
class Extension;
}  // namespace extensions

namespace domicile {

// The keys of extensions' chrome.commands, which a desk has no
// chrome://extensions/shortcuts for. The config gives them
// (`extensions.settings.<id>.commands`) and the Settings app does.
// See docs/architecture/EXTENSIONS.md#settings.

// Keys by command name, as ExtensionSettings::commands has them.
using CommandKeys = std::map<std::string, std::optional<std::string>>;

// Why the user cannot give `extension` these keys: a command it does not
// have, keys Chrome cannot bind, or keys the shell or another command holds,
// which it names. Nothing if they can.
std::optional<std::string> WhyNotKeys(Profile& profile,
                                      const extensions::Extension& extension,
                                      const CommandKeys& keys);

// Gives `extension` keys that WhyNotKeys has nothing against.
void SetKeys(Profile& profile,
             const extensions::Extension& extension,
             const CommandKeys& keys);

// Gives each installed extension the keys the config's `keys` has for it, by
// extension id, or its manifest's where the config no longer has any. All are
// let go of before any is given, so two commands can trade. One that cannot
// have its keys has none, and the log says who holds them. The shell's own are
// given: it may let go of them.
void ApplyConfigKeys(Profile& profile,
                     const std::map<std::string, CommandKeys>& keys);

// Gives `extension`, in `profile`, the keys its copy in `from` has, taking
// them from whichever of `profile`'s commands holds them.
void TakeUpKeys(Profile& profile,
                const extensions::Extension& extension,
                Profile& from);

// `extension`'s commands and their keys. `configured` are those the config
// gives it, for the ones it could not have.
std::vector<ListedCommand> ListCommands(Profile& profile,
                                        const extensions::Extension& extension,
                                        const CommandKeys& configured);

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_EXTENSION_KEYS_H_
