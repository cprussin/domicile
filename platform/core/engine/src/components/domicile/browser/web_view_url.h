// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_WEB_VIEW_URL_H_
#define COMPONENTS_DOMICILE_BROWSER_WEB_VIEW_URL_H_

#include <optional>
#include <string_view>

#include "url/gurl.h"

namespace url {
class Origin;
}  // namespace url

namespace domicile {

// Whether a <webview> pinned to app host `app_host` may show `url`. A guest no
// app was opened in has an empty `app_host`.
//
// Anything but domicile://, except the app the guest is pinned to (see
// docs/architecture/APP-MODULES.md). A document on domicile://shell has the
// shell's origin, which is the only access control on the compositor's control
// channel and on guest creation, so a guest on it would act as a second shell
// steered by whatever supplied the URL (e.g. `target="_blank"` or an
// extension's `tabs.update`). An app's host follows from its path, so an
// unpinned guest on one would be any directory opened as an app. The shell is
// refused whatever the guest is pinned to, so a wrong pin can't open it.
// The check reads the origin, not the scheme, so shell-minted blobs and
// view-source: URLs are refused too. So is a view-source: of a view-source:.
bool MayShowInWebView(const GURL& url, std::string_view app_host);

// The https address whose logins may fill a form in a frame at `url`, whose
// origin is `frame` in a page whose origin is `page`. Without its query. For a
// document with no address of its own, such as an about:srcdoc, that of the
// site it belongs to. Empty for a page that has none, and for a frame of its
// origin: the form is the page's own. Nothing for any other frame, so no one
// takes its form for the page's.
std::optional<GURL> LoginAddress(const GURL& url,
                                 const url::Origin& frame,
                                 const url::Origin& page);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_WEB_VIEW_URL_H_
