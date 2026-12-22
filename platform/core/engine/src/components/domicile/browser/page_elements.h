// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_PAGE_ELEMENTS_H_
#define COMPONENTS_DOMICILE_BROWSER_PAGE_ELEMENTS_H_

#include "components/domicile/mojom/page_elements.mojom.h"

namespace domicile {

// Whether a page's renderer may have sent these: within page_elements.mojom's
// limits, in UTF-8, with selectors escaped as css_selectors.h escapes them and
// boxes that are somewhere. A page's own content cannot
// break one, so a renderer that does is compromised, and the browser ends it
// instead of handing the shell what it sent.
bool IsAllowed(const mojom::PointedElement& pointed);
bool IsAllowed(const mojom::PageOutlines& outlines);

// What the browser says it ended a renderer for.
inline constexpr char kPageElementsNotAllowed[] =
    "domicile: a page described its elements past the limits.";

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_PAGE_ELEMENTS_H_
