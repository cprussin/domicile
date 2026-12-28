// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_ELECTRON_SOCKET_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_ELECTRON_SOCKET_H_

#include <set>
#include <string>

#include "base/memory/weak_ptr.h"

namespace domicile {

class ElectronSession;
struct WebViewPartition;

// Starts taking Electron apps on --domicile-electron-socket: each connection
// is one app's `electron-host`, and its windows are app windows on the desk.
// Does nothing without that switch. See docs/architecture/ELECTRON-APPS.md.
//
// Lives in //chrome because the windows are DeskWindows'. Called once, on the
// UI thread, from StartDesk.
void StartElectronSocket();

// The session of a running app whose storage is `partition`, or nothing. Two
// connections of one app share its storage: ElectronSessionServing picks, by
// which `listens`.
base::WeakPtr<ElectronSession> ElectronSessionIn(
    const WebViewPartition& partition,
    bool (ElectronSession::*listens)() const);

// The same, by which handles `scheme`.
base::WeakPtr<ElectronSession> ElectronSessionHandling(
    const WebViewPartition& partition,
    const std::string& scheme);

// Every scheme one of those sessions handles that the network does not. See
// ElectronSession::LocalSchemes.
std::set<std::string> ElectronLocalSchemesIn(const WebViewPartition& partition,
                                             bool reads_files);

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_ELECTRON_SOCKET_H_
