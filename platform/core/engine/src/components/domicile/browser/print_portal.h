// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_PRINT_PORTAL_H_
#define COMPONENTS_DOMICILE_BROWSER_PRINT_PORTAL_H_

#include <cstdint>
#include <optional>
#include <string>
#include <variant>
#include <vector>

#include "base/files/scoped_file.h"
#include "base/functional/callback.h"
#include "base/memory/read_only_shared_memory_region.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "dbus/object_proxy.h"
#include "ui/gfx/geometry/size.h"

namespace dbus {
class ErrorResponse;
class MethodCall;
class MessageReader;
class Response;
}  // namespace dbus

namespace domicile {

// The desktop's print dialog, for a page the engine draws again as the user
// changes the paper: the compositor's `com.domicile_desktop.Print`, beside its
// portals. The engine calls it and exports nothing, so each call that gives
// the engine work returns once there is some. See
// platform/portals/print/src/engine.rs.

// Pages counted from 1, both ends included.
struct PrintPageRange {
  bool operator==(const PrintPageRange&) const = default;

  uint32_t first = 0;
  uint32_t last = 0;
};

// How the desktop wants a page drawn.
struct PrintLayout {
  PrintLayout();
  PrintLayout(const PrintLayout&);
  PrintLayout& operator=(const PrintLayout&);
  ~PrintLayout();
  bool operator==(const PrintLayout&) const = default;

  // The paper upright, in micrometers.
  gfx::Size paper;
  // Whether the page runs along the paper's long side.
  bool landscape = false;
  // Empty for every page.
  std::vector<PrintPageRange> pages;
};

// How a page's print ended.
enum class PrintEnd {
  kPrinted,
  kCanceled,
  kFailed,
};

// What a page being printed does next.
using PrintStep = std::variant<PrintLayout, PrintEnd>;

// The compositor's Print interface.
scoped_refptr<dbus::ObjectProxy> DesktopPrintProxy();

// One page's print dialog. Gone, it takes the dialog down.
class PrintDialog {
 public:
  // Runs with each layout to draw, answered with `Drawn` or `NotDrawn` before
  // the next, and with the end, last. It may destroy this.
  using Next = base::RepeatingCallback<void(PrintStep)>;

  // Asks about the page named `title`.
  PrintDialog(scoped_refptr<dbus::ObjectProxy> desktop,
              const std::string& title,
              Next next);
  PrintDialog(const PrintDialog&) = delete;
  PrintDialog& operator=(const PrintDialog&) = delete;
  ~PrintDialog();

  // The page as the PDF in `document`.
  void Drawn(base::ReadOnlySharedMemoryRegion document);
  void NotDrawn(const std::string& why);

 private:
  // Static, to stop a page that went before the desktop numbered it.
  static void OnAsked(base::WeakPtr<PrintDialog> dialog,
                      scoped_refptr<dbus::ObjectProxy> desktop,
                      dbus::Response* response,
                      dbus::ErrorResponse* error);

  void AskNext();
  // Waits for the end apart from the next layout: the user can cancel while the
  // page is drawn, when nothing waits for that.
  void AskEnd();
  void SendDocument(base::ScopedFD document);
  void Answer(dbus::MethodCall& answer);
  void OnNext(dbus::Response* response, dbus::ErrorResponse* error);
  void OnEnd(dbus::Response* response, dbus::ErrorResponse* error);
  void Do(PrintStep step);

  const scoped_refptr<dbus::ObjectProxy> desktop_;
  const Next next_;
  // The desktop's number for the page, while it is being printed.
  std::optional<uint32_t> page_;
  base::WeakPtrFactory<PrintDialog> weak_factory_{this};
};

// A PDF a print dialog shows, for the engine to turn into pictures.
struct PrintDocument {
  std::string pdf;
  // A page's picture, in pixels.
  gfx::Size page;
  // The picture's dots an inch.
  int dpi = 0;
};

// Turns the PDFs of the desktop's print dialogs into PWG Raster, one at a
// time, for as long as it lives.
class PrintDocuments {
 public:
  // The PWG Raster, or an invalid region for a document it could not convert.
  using Converted = base::OnceCallback<void(base::ReadOnlySharedMemoryRegion)>;
  using Convert = base::RepeatingCallback<void(PrintDocument, Converted)>;

  PrintDocuments(scoped_refptr<dbus::ObjectProxy> desktop, Convert convert);
  PrintDocuments(const PrintDocuments&) = delete;
  PrintDocuments& operator=(const PrintDocuments&) = delete;
  ~PrintDocuments();

 private:
  void OnOwnerChanged(const std::string& old_owner,
                      const std::string& new_owner);
  void OnAvailable(bool available);
  void Ask();
  void OnDocument(dbus::Response* response, dbus::ErrorResponse* error);
  void OnRead(uint32_t id,
              gfx::Size page,
              int dpi,
              std::optional<std::string> pdf);
  void OnConverted(uint32_t id, base::ReadOnlySharedMemoryRegion raster);
  void SendRaster(uint32_t id, base::ScopedFD raster);

  const scoped_refptr<dbus::ObjectProxy> desktop_;
  const Convert convert_;
  // Whether a document is waited for or being converted.
  bool busy_ = false;
  base::WeakPtrFactory<PrintDocuments> weak_factory_{this};
};

// The step that is the rest of a reply, or nullopt for one of another shape.
std::optional<PrintStep> ReadPrintStep(dbus::MessageReader& reader);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_PRINT_PORTAL_H_
