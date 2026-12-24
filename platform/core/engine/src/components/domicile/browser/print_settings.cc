// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/print_settings.h"

#include <utility>

#include "base/numerics/safe_conversions.h"
#include "components/domicile/browser/print_portal.h"
#include "printing/mojom/print.mojom.h"
#include "printing/print_job_constants.h"
#include "printing/units.h"

namespace domicile {

namespace {

// All of the paper: the desktop's dialog names no printer's margins, and the
// page keeps its own.
base::DictValue PaperOf(const PrintLayout& layout) {
  return base::DictValue()
      .Set(printing::kSettingMediaSizeWidthMicrons, layout.paper.width())
      .Set(printing::kSettingMediaSizeHeightMicrons, layout.paper.height())
      .Set(printing::kSettingsImageableAreaLeftMicrons, 0)
      .Set(printing::kSettingsImageableAreaBottomMicrons, 0)
      .Set(printing::kSettingsImageableAreaRightMicrons, layout.paper.width())
      .Set(printing::kSettingsImageableAreaTopMicrons, layout.paper.height());
}

base::ListValue PagesOf(const PrintLayout& layout) {
  base::ListValue pages;
  for (const PrintPageRange& range : layout.pages) {
    pages.Append(base::DictValue()
                     .Set(printing::kSettingPageRangeFrom,
                          base::saturated_cast<int>(range.first))
                     .Set(printing::kSettingPageRangeTo,
                          base::saturated_cast<int>(range.last)));
  }
  return pages;
}

}  // namespace

base::DictValue PrintSettingsFor(const PrintLayout& layout,
                                 const PrintDrawing& drawing) {
  return base::DictValue()
      .Set(printing::kIsFirstRequest, drawing.request == 0)
      .Set(printing::kPreviewRequestID, drawing.request)
      .Set(printing::kPreviewUIID, drawing.print.ToString())
      // Not kPdf, which draws a page with a size of its own at that size
      // whatever the paper.
      .Set(printing::kSettingPrinterType,
           static_cast<int>(printing::mojom::PrinterType::kLocal))
      .Set(printing::kSettingDeviceName, "")
      .Set(printing::kSettingMediaSize, PaperOf(layout))
      .Set(printing::kSettingLandscape, layout.landscape)
      .Set(printing::kSettingPageRange, PagesOf(layout))
      .Set(printing::kSettingShouldPrintSelectionOnly, drawing.selection_only)
      .Set(printing::kSettingPreviewModifiable, !drawing.is_pdf)
      .Set(printing::kSettingMarginsType,
           static_cast<int>(printing::mojom::MarginType::kDefaultMargins))
      .Set(printing::kSettingScalingType, printing::DEFAULT)
      .Set(printing::kSettingScaleFactor, 100)
      .Set(printing::kSettingHeaderFooterEnabled, false)
      .Set(printing::kSettingShouldPrintBackgrounds, false)
      .Set(printing::kSettingRasterizePdf, false)
      .Set(printing::kSettingDpiHorizontal, printing::kDefaultPdfDpi)
      .Set(printing::kSettingDpiVertical, printing::kDefaultPdfDpi)
      .Set(printing::kSettingColor,
           static_cast<int>(printing::mojom::ColorModel::kColor))
      .Set(printing::kSettingDuplexMode,
           static_cast<int>(printing::mojom::DuplexMode::kSimplex))
      .Set(printing::kSettingPagesPerSheet, 1)
      .Set(printing::kSettingCopies, 1)
      .Set(printing::kSettingCollate, true);
}

}  // namespace domicile
