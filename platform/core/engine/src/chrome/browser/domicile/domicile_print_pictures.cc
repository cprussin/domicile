// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_print_pictures.h"

#include <memory>
#include <optional>
#include <utility>

#include "base/functional/bind.h"
#include "base/memory/ref_counted_memory.h"
#include "base/no_destructor.h"
#include "chrome/browser/printing/pwg_raster_converter.h"
#include "components/domicile/browser/print_portal.h"
#include "printing/mojom/print.mojom.h"
#include "printing/pdf_render_settings.h"
#include "printing/pwg_raster_settings.h"
#include "ui/gfx/geometry/point.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/size.h"

namespace domicile {

namespace {

void Convert(PrintDocument document, PrintDocuments::Converted converted) {
  // A turned page is turned back to fill its picture, as a printer does.
  const printing::PdfRenderSettings pages(
      gfx::Rect(document.page), gfx::Point(),
      gfx::Size(document.dpi, document.dpi), /*autorotate=*/true,
      /*use_color=*/true, printing::PdfRenderSettings::NORMAL);
  const printing::PwgRasterSettings pictures{
      .duplex_mode = printing::mojom::DuplexMode::kSimplex,
      .odd_page_transform = printing::TRANSFORM_NORMAL,
      .rotate_all_pages = false,
      .reverse_page_order = false,
      .use_color = true};
  const auto pdf =
      base::MakeRefCounted<base::RefCountedString>(std::move(document.pdf));
  std::unique_ptr<printing::PwgRasterConverter> converter =
      printing::PwgRasterConverter::CreateDefault();
  printing::PwgRasterConverter& started = *converter;
  // The callback holds the converter, which stops converting once it goes.
  started.Start(
      /*use_skia=*/std::nullopt, pdf.get(), pages, pictures,
      base::BindOnce(
          [](std::unique_ptr<printing::PwgRasterConverter> converter,
             PrintDocuments::Converted converted,
             base::ReadOnlySharedMemoryRegion raster) {
            std::move(converted).Run(std::move(raster));
          },
          std::move(converter), std::move(converted)));
}

}  // namespace

void StartPrintPictures() {
  static base::NoDestructor<PrintDocuments> documents(
      DesktopPrintProxy(), base::BindRepeating(&Convert));
}

}  // namespace domicile
