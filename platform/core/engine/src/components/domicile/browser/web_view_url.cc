// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/web_view_url.h"

#include <optional>
#include <string_view>

#include "components/domicile/browser/shell_origin.h"
#include "components/domicile/common/domicile_scheme.h"
#include "url/gurl.h"
#include "url/origin.h"
#include "url/url_constants.h"

namespace domicile {

bool MayShowInWebView(const GURL& url, std::string_view app_host) {
  // Unwrapped once: each level of a long nested one copies the rest of it, and
  // no page has the source of a source.
  const GURL page = url.SchemeIs(url::kViewSourceScheme)
                        ? GURL(url.GetContent())
                        : url;
  // A javascript: address runs in the page already there, as its site.
  if (page.SchemeIs(url::kViewSourceScheme) ||
      page.SchemeIs(url::kJavaScriptScheme)) {
    return false;
  }
  const url::Origin origin = url::Origin::Create(page);
  return origin.scheme() != kDomicileScheme ||
         (!app_host.empty() && origin.host() == app_host &&
          !IsShellOrigin(origin));
}

std::optional<GURL> LoginAddress(const GURL& url,
                                 const url::Origin& frame,
                                 const url::Origin& page) {
  if (url.SchemeIs(url::kHttpsScheme)) {
    GURL::Replacements bare;
    bare.ClearQuery();
    bare.ClearRef();
    bare.ClearUsername();
    bare.ClearPassword();
    return url.ReplaceComponents(bare);
  }
  if (!frame.opaque() && frame.scheme() == url::kHttpsScheme) {
    return frame.GetURL();
  }
  return frame.IsSameOriginWith(page) ? std::make_optional(GURL())
                                      : std::nullopt;
}

}  // namespace domicile
