// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_PAGE_DRAG_DROP_DATA_H_
#define COMPONENTS_DOMICILE_BROWSER_PAGE_DRAG_DROP_DATA_H_

#include "components/domicile/browser/page_drag.h"

namespace content {
struct DropData;
}

namespace domicile {

// What `data` carries for a native window. Its own files are left out: a
// native window's drag of files does not reach the desk, and a page has none.
PageDragContents ContentsOfDrop(const content::DropData& data);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_PAGE_DRAG_DROP_DATA_H_
