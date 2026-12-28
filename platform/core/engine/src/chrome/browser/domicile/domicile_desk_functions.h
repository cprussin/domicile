// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_DESK_FUNCTIONS_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_DESK_FUNCTIONS_H_

namespace content {
class BrowserContext;
}  // namespace content

namespace extensions {
class Extension;
}  // namespace extensions

namespace domicile {

// Registers the desk's chrome.tabs, chrome.windows, search.query,
// sessions.restore, action.openPopup and sidePanel.open and close functions in
// place of Chrome's.
// ExtensionFunctionRegistry::Register replaces entries by name, so Chrome's
// code needs no patch.
//
// Each call acts where its target lives (docs/architecture/EXTENSIONS.md#tabs):
//
//   tabs.query                    every window's tabs, matched by
//                                 //components/domicile:desk_tabs
//   tabs.update {url, muted}      the guest's WebContents
//   tabs.update {active}          the shell, as `domicile-focus-request`
//   windows.update {focused}      the same, on that window's active tab
//   tabs.highlight                the same, on the first tab named, which is
//                                 active before it answers
//   tabs.create {url}             opens a browser window in the current normal
//                                 window. Answered with the next tab it gains
//   search.query                  the guest's WebContents, or a new tab, as
//                                 tabs.create. An app's window is refused, as
//                                 tabs.update {url} refuses it
//   tabs.move                     the window its tab is in, which the shell
//                                 hears as `extensionWindow`. Reordering a
//                                 window's tabs is refused
//   windows.create {type: popup,  a popup window, made here with no tab, plus
//   url}                          a browser window as its tab. Answered once
//                                 the tab is attached
//   windows.create {tabId}        a normal window, holding that tab
//   tabs.remove                   closes a browser window, or fires
//                                 `domicile-close` on a shell's own page.
//                                 Answered immediately
//   windows.remove                an extension's window's tabs, the same way.
//                                 The desk's own window is refused
//   tabs.setZoom, getZoom         the guest's zoom, as its element's setZoom
//                                 sets it: per site, through HostZoomMap, or
//                                 per tab in its zoom mode
//   tabs.getZoomSettings,         the guest's zoom mode, which Chrome's
//   setZoomSettings               ZoomController keeps, as for a Chrome tab
//   windows.get, getCurrent,      the desk's window and those extensions
//   getLastFocused, getAll        opened. "Current" is the caller's tab's
//                                 window, or for a caller in no tab the normal
//                                 one whose tab last took focus
//   action.openPopup              the shell's tray, as
//                                 `extensionpopuprequested`. Answered once the
//                                 shell is asked
//   sidePanel.open                a popup window showing the side panel, with
//                                 no size asked, so the shell tiles it, or
//                                 the one already showing it raised. No user
//                                 gesture asked
//   sidePanel.close               closes that window
//   search.query                  the tab named, the caller's or the active one,
//                                 or a new tab, at the profile's search engine
//   sessions.restore              opens the profile's last closed browser window
//                                 again. By session id is refused: the desk
//                                 lists no session
//   RefusedOnDesk()               `not supported on a Domicile desk`
//
// Other functions (tabs.get, reload, sendMessage, executeScript, goBack) are
// Chrome's, which find desk tabs through the lookup hooks.
void RegisterDeskFunctions();

// Opens `extension`'s side panel for tab `tab_id` on `context`'s desk, as
// sidePanel.open does, or closes the window showing it: what an action does
// under setPanelBehavior({openPanelOnActionClick: true}). The caller asks
// SidePanelService::HasSidePanelActionForTab first.
void ToggleSidePanel(content::BrowserContext* context,
                     const extensions::Extension& extension,
                     int tab_id);

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_DESK_FUNCTIONS_H_
