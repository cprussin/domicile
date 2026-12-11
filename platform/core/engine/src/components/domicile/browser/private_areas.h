// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_PRIVATE_AREAS_H_
#define COMPONENTS_DOMICILE_BROWSER_PRIVATE_AREAS_H_

#include <string>
#include <vector>

#include "base/types/expected.h"
#include "base/values.h"
#include "ui/gfx/geometry/rect.h"

namespace domicile {

// The attribute a shell marks what shows a private page with, such as a
// private window's title or address. See docs/AGENTS.md.
inline constexpr char kPrivateAttribute[] = "data-domicile-private";

// The script `private_areas` runs in the shell's page, in a world of its own:
// for each element marked kPrivateAttribute, through open shadow roots, the
// box of what it draws, as [x, y, width, height] in CSS pixels.
//
// What a mark draws is its own box and every descendant's, each grown by its
// box shadows and outline, so a dot hung off a tab's icon is covered too. A
// box is cut to the boxes its in-flow ancestors clip their overflow to, so a
// long title cut to its tab covers only the tab; one taken out of flow is
// not cut, since what clips it is not known here, and covers more rather
// than less. What is not drawn, under `opacity: 0` or `visibility: hidden`,
// covers nothing, such as a tooltip mounted unseen at the page's corner
// before it is placed.
// Defined in private_areas.cc: a raw string stays out of headers, which C
// may include and would read another way (see tools/security-gate).
extern const char16_t kMarkedPrivateScript[];

// What kMarkedPrivateScript `said`, each box grown to whole pixels, or why it
// is not what the script returns.
base::expected<std::vector<gfx::Rect>, std::string> MarkedPrivateAreas(
    const base::Value& said);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_PRIVATE_AREAS_H_
