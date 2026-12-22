// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ELECTRON_APP_SCHEMES_H_
#define COMPONENTS_DOMICILE_BROWSER_ELECTRON_APP_SCHEMES_H_

#include <vector>

#include "components/domicile/common/electron_schemes.h"

namespace domicile {

// The schemes the desk's Electron apps registered since the engine started
// (protocol.registerSchemesAsPrivileged), which the browser hands each process
// it starts. An app that quits leaves its schemes: they mean nothing without
// it.

// Every one so far. Any thread.
std::vector<ElectronScheme> ElectronAppSchemes();

// Joins `schemes` to them and registers them in this process. A scheme
// another app registered too has the privileges either asked for. The
// network service, which runs already, is the caller's to tell. Any thread.
void AddElectronAppSchemes(const std::vector<ElectronScheme>& schemes);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ELECTRON_APP_SCHEMES_H_
