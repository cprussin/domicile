// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/print_settings.h"

#include <memory>

#include "base/unguessable_token.h"
#include "base/values.h"
#include "components/domicile/browser/print_portal.h"
#include "printing/print_settings.h"
#include "printing/print_settings_conversion.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/size.h"

namespace domicile {
namespace {

// What Chrome's PrintViewManager makes of the settings.
std::unique_ptr<printing::PrintSettings> Read(const PrintLayout& layout,
                                              const PrintDrawing& drawing) {
  return printing::PrintSettingsFromJobSettings(
      PrintSettingsFor(layout, drawing));
}

PrintDrawing Drawing() {
  PrintDrawing drawing;
  drawing.print = base::UnguessableToken::Create();
  return drawing;
}

TEST(DomicilePrintSettingsTest, ThePaperIsUsedToItsEdges) {
  PrintLayout layout;
  layout.paper = gfx::Size(215900, 279400);
  const std::unique_ptr<printing::PrintSettings> settings =
      Read(layout, Drawing());
  ASSERT_TRUE(settings);
  EXPECT_FALSE(settings->landscape());
  EXPECT_EQ(settings->requested_media().size_microns, layout.paper);
  EXPECT_EQ(settings->page_setup_device_units().physical_size(),
            gfx::Size(2550, 3300));
  EXPECT_EQ(settings->page_setup_device_units().printable_area(),
            gfx::Rect(2550, 3300));
  EXPECT_TRUE(settings->ranges().empty());
}

TEST(DomicilePrintSettingsTest, LandscapeTurnsThePaper) {
  PrintLayout layout;
  layout.paper = gfx::Size(215900, 279400);
  layout.landscape = true;
  const std::unique_ptr<printing::PrintSettings> settings =
      Read(layout, Drawing());
  ASSERT_TRUE(settings);
  EXPECT_TRUE(settings->landscape());
  EXPECT_EQ(settings->page_setup_device_units().physical_size(),
            gfx::Size(3300, 2550));
}

TEST(DomicilePrintSettingsTest, OnlyThePagesAskedForAreDrawn) {
  PrintLayout layout;
  layout.paper = gfx::Size(210000, 297000);
  layout.pages = {{2, 3}};
  const std::unique_ptr<printing::PrintSettings> settings =
      Read(layout, Drawing());
  ASSERT_TRUE(settings);
  ASSERT_EQ(settings->ranges().size(), 1u);
  EXPECT_EQ(settings->ranges()[0].from, 1u);
  EXPECT_EQ(settings->ranges()[0].to, 2u);
}

TEST(DomicilePrintSettingsTest, TheSelectionAloneIsDrawnWhenAskedFor) {
  PrintLayout layout;
  layout.paper = gfx::Size(210000, 297000);
  PrintDrawing drawing = Drawing();
  EXPECT_FALSE(Read(layout, drawing)->selection_only());
  drawing.selection_only = true;
  EXPECT_TRUE(Read(layout, drawing)->selection_only());
}

}  // namespace
}  // namespace domicile
