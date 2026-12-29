// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_PERMISSIONS_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_PERMISSIONS_H_

#include "base/functional/callback_forward.h"

namespace content {
class RenderFrameHost;
class WebContents;
}  // namespace content

namespace domicile {

struct ElectronPermissionDetails;

// Permission prompts for <webview> guests, answered by the shell, or on
// Domicile's own screen when the shell may not answer (`app-requests`).
//
// Chrome draws a prompt as a bubble anchored to a browser window's location
// bar. A guest has no browser window, so a request went unanswered. This gives
// `guest` Chrome's PermissionRequestManager, with a prompt that asks the
// element through PermissionRequested (see
// components/domicile/mojom/web_view_guest.mojom), or the screen through
// AskForSite (domicile_own_screen.h). Chrome's settings, embargo and request
// grouping are unchanged.
//
// A request the shell has no kind for (components/domicile/browser/
// site_permissions.h) is ignored: no grant, nothing stored.
//
// An Electron app's page asks its app instead (patch 0465), each request anew:
// the session's permission request handler decides, or grants all when there is
// none, as in Electron. Nothing is stored, as the profile's settings are the
// user's own browser windows' too.
//
// An Electron app's page may show notifications without asking, as in
// Electron, and reach this machine and its network.
//
// An Electron app's page whose session has a permission check handler reads
// the app's answers for its checks, and its media checks (patch 0416 and
// ElectronSession::CheckPermission), and so do its workers' (patch 0469). With
// no handler they are granted. No check of theirs reads the
// profile's settings.
//
// Called from AttachTabHelpers, before the guest's first navigation.
void AttachPermissionPrompts(content::WebContents& guest);

// Asks the app whose page `frame` is in for `details`, which needs no address
// or frame named, and runs `answered` once: no when the app or the window goes
// first, and yes, as in Electron, when the session has no permission request
// handler.
void AskElectronApp(content::RenderFrameHost& frame,
                    ElectronPermissionDetails details,
                    base::OnceCallback<void(bool granted)> answered);

// Routes guests' camera and microphone requests through Chrome's
// MediaCaptureDevicesDispatcher, which asks through the prompt above. See
// MediaAccess in components/domicile/browser/web_view_guest.h.
//
// Called once from StartDesk, before any guest exists.
void UseChromeForGuestMedia();

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_PERMISSIONS_H_
