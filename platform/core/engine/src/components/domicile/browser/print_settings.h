// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_PRINT_SETTINGS_H_
#define COMPONENTS_DOMICILE_BROWSER_PRINT_SETTINGS_H_

#include "base/unguessable_token.h"
#include "base/values.h"

namespace domicile {

struct PrintLayout;

// One drawing of a page.
struct PrintDrawing {
  // The print it is for, and its number there.
  base::UnguessableToken print;
  int request = 0;
  // Whether only the selection is drawn.
  bool selection_only = false;
  // Whether the page is a PDF, whose own layout is kept.
  bool is_pdf = false;
};

// `drawing` laid out as `layout`, as Chrome's Print Preview page asks a
// renderer for it. The printer does copies, sides, color and pages a sheet.
base::DictValue PrintSettingsFor(const PrintLayout& layout,
                                 const PrintDrawing& drawing);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_PRINT_SETTINGS_H_
