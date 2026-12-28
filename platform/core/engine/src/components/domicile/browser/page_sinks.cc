// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/page_sinks.h"

#include "base/check.h"

namespace domicile {

namespace {

PageSinks* g_page_sinks = nullptr;

}  // namespace

void SetPageSinks(PageSinks& sinks) {
  CHECK(!g_page_sinks);
  g_page_sinks = &sinks;
}

PageSinks& GetPageSinks() {
  CHECK(g_page_sinks);
  return *g_page_sinks;
}

}  // namespace domicile
