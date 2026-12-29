// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/print_portal.h"

#include <stdio.h>
#include <sys/mman.h>
#include <unistd.h>

#include <limits>
#include <string_view>
#include <utility>

#include "base/check.h"
#include "base/files/file_util.h"
#include "base/functional/bind.h"
#include "base/functional/callback_helpers.h"
#include "base/location.h"
#include "base/logging.h"
#include "base/memory/shared_memory_mapping.h"
#include "base/numerics/safe_conversions.h"
#include "base/strings/utf_string_conversion_utils.h"
#include "base/task/thread_pool.h"
#include "components/dbus/thread_linux/dbus_thread_linux.h"
#include "dbus/bus.h"
#include "dbus/message.h"
#include "dbus/object_path.h"
#include "dbus/object_proxy.h"

namespace domicile {

namespace {

constexpr char kBackend[] = "org.freedesktop.impl.portal.desktop.domicile";
constexpr char kBackendPath[] = "/org/freedesktop/portal/desktop";
constexpr char kInterface[] = "com.domicile_desktop.Print";
constexpr char kPrintPage[] = "PrintPage";
constexpr char kNext[] = "Next";
constexpr char kDrawn[] = "Drawn";
constexpr char kNotDrawn[] = "NotDrawn";
constexpr char kEnded[] = "Ended";
constexpr char kStop[] = "Stop";
constexpr char kNextDocument[] = "NextDocument";
constexpr char kConverted[] = "Converted";
constexpr char kNotConverted[] = "NotConverted";

// The desktop's numbers for `PrintStep`.
constexpr uint32_t kDraw = 0;
constexpr uint32_t kPrinted = 1;
constexpr uint32_t kCanceled = 2;
constexpr uint32_t kFailed = 3;

// The longest a D-Bus call may wait. Work that takes longer to come is asked
// for again.
constexpr int kLongest = dbus::ObjectProxy::TIMEOUT_MAX;

bool TimedOut(dbus::ErrorResponse* error) {
  return error && error->GetErrorName() == "org.freedesktop.DBus.Error.NoReply";
}

// Why a call failed, for the log.
std::string Reason(dbus::ErrorResponse* error) {
  if (!error) {
    return "the session bus gave no answer";
  }
  std::string message;
  dbus::MessageReader(error).PopString(&message);
  return error->GetErrorName() + ": " + message;
}

// Nothing to do once it is answered.
void Tell(dbus::ObjectProxy& desktop, dbus::MethodCall& call) {
  desktop.CallMethod(&call, dbus::ObjectProxy::TIMEOUT_USE_DEFAULT,
                     base::DoNothing());
}

void Stop(dbus::ObjectProxy& desktop, uint32_t page) {
  dbus::MethodCall stop(kInterface, kStop);
  dbus::MessageWriter(&stop).AppendUint32(page);
  Tell(desktop, stop);
}

// `contents` in a file of its own, at its start. Invalid when there is no room
// for one.
base::ScopedFD FileOf(base::ReadOnlySharedMemoryRegion contents) {
  const base::ReadOnlySharedMemoryMapping mapping = contents.Map();
  base::ScopedFD file(memfd_create("domicile-print", MFD_CLOEXEC));
  if (!mapping.IsValid() || !file.is_valid() ||
      !base::WriteFileDescriptor(file.get(),
                                 mapping.GetMemoryAsSpan<const uint8_t>()) ||
      lseek(file.get(), 0, SEEK_SET) != 0) {
    PLOG(ERROR) << "domicile: a print's pages could not be written";
    return base::ScopedFD();
  }
  return file;
}

// All of `pipe`.
std::optional<std::string> ContentsOf(base::ScopedFD pipe) {
  const base::ScopedFILE file(fdopen(pipe.release(), "r"));
  std::string contents;
  if (!file || !base::ReadStreamToString(file.get(), &contents)) {
    PLOG(ERROR) << "domicile: a print's document could not be read";
    return std::nullopt;
  }
  return contents;
}

// `FileOf(contents)`, off this sequence.
void WriteFile(base::ReadOnlySharedMemoryRegion contents,
               base::OnceCallback<void(base::ScopedFD)> written) {
  base::ThreadPool::PostTaskAndReplyWithResult(
      FROM_HERE, {base::MayBlock(), base::TaskPriority::USER_VISIBLE},
      base::BindOnce(&FileOf, std::move(contents)), std::move(written));
}

// A size of `width` and `height`, unless it is empty or too large for one.
std::optional<gfx::Size> SizeOf(uint32_t width, uint32_t height) {
  if (width == 0 || height == 0 ||
      !base::IsValueInRangeForNumericType<int>(width) ||
      !base::IsValueInRangeForNumericType<int>(height)) {
    return std::nullopt;
  }
  return gfx::Size(static_cast<int>(width), static_cast<int>(height));
}

// The end the desktop numbers `what`, or nullopt for none.
std::optional<PrintEnd> EndOf(uint32_t what) {
  switch (what) {
    case kPrinted:
      return PrintEnd::kPrinted;
    case kCanceled:
      return PrintEnd::kCanceled;
    case kFailed:
      return PrintEnd::kFailed;
    default:
      return std::nullopt;
  }
}

// `text` as D-Bus carries it. A page's title may hold a noncharacter, such as
// U+FFFF, and AppendString stops the browser at one.
std::string Sendable(std::string_view text) {
  std::string sendable;
  for (size_t at = 0; at < text.size(); ++at) {
    base_icu::UChar32 character = 0;
    if (!base::ReadUnicodeCharacter(text, &at, &character) ||
        !base::IsValidCharacter(character)) {
      character = 0xFFFD;
    }
    base::WriteUnicodeCharacter(character, &sendable);
  }
  return sendable;
}

}  // namespace

PrintLayout::PrintLayout() = default;
PrintLayout::PrintLayout(const PrintLayout&) = default;
PrintLayout& PrintLayout::operator=(const PrintLayout&) = default;
PrintLayout::~PrintLayout() = default;

scoped_refptr<dbus::ObjectProxy> DesktopPrintProxy() {
  return base::WrapRefCounted(
      dbus_thread_linux::GetSharedSessionBus()->GetObjectProxy(
          kBackend, dbus::ObjectPath(kBackendPath)));
}

PrintDialog::PrintDialog(scoped_refptr<dbus::ObjectProxy> desktop,
                         const std::string& title,
                         Next next)
    : desktop_(std::move(desktop)), next_(std::move(next)) {
  dbus::MethodCall ask(kInterface, kPrintPage);
  dbus::MessageWriter(&ask).AppendString(Sendable(title));
  desktop_->CallMethodWithErrorResponse(
      &ask, dbus::ObjectProxy::TIMEOUT_USE_DEFAULT,
      base::BindOnce(&PrintDialog::OnAsked, weak_factory_.GetWeakPtr(),
                     desktop_));
}

PrintDialog::~PrintDialog() {
  if (page_) {
    Stop(*desktop_, *page_);
  }
}

void PrintDialog::Drawn(base::ReadOnlySharedMemoryRegion document) {
  WriteFile(std::move(document), base::BindOnce(&PrintDialog::SendDocument,
                                                weak_factory_.GetWeakPtr()));
}

void PrintDialog::NotDrawn(const std::string& why) {
  CHECK(page_);
  dbus::MethodCall answer(kInterface, kNotDrawn);
  dbus::MessageWriter writer(&answer);
  writer.AppendUint32(*page_);
  writer.AppendString(why);
  Answer(answer);
}

// static
void PrintDialog::OnAsked(base::WeakPtr<PrintDialog> dialog,
                          scoped_refptr<dbus::ObjectProxy> desktop,
                          dbus::Response* response,
                          dbus::ErrorResponse* error) {
  uint32_t page = 0;
  const bool numbered =
      response && dbus::MessageReader(response).PopUint32(&page);
  if (dialog && numbered) {
    dialog->page_ = page;
    dialog->AskEnd();
    dialog->AskNext();
  } else if (dialog) {
    LOG(ERROR) << "domicile: the desktop cannot print a page: "
               << (response ? "its reply has another shape" : Reason(error));
    dialog->Do(PrintEnd::kFailed);
  } else if (numbered) {
    Stop(*desktop, page);
  }
}

void PrintDialog::AskNext() {
  CHECK(page_);
  dbus::MethodCall ask(kInterface, kNext);
  dbus::MessageWriter(&ask).AppendUint32(*page_);
  Answer(ask);
}

void PrintDialog::AskEnd() {
  CHECK(page_);
  dbus::MethodCall ask(kInterface, kEnded);
  dbus::MessageWriter(&ask).AppendUint32(*page_);
  desktop_->CallMethodWithErrorResponse(
      &ask, kLongest,
      base::BindOnce(&PrintDialog::OnEnd, weak_factory_.GetWeakPtr()));
}

void PrintDialog::SendDocument(base::ScopedFD document) {
  if (document.is_valid()) {
    CHECK(page_);
    dbus::MethodCall answer(kInterface, kDrawn);
    dbus::MessageWriter writer(&answer);
    writer.AppendUint32(*page_);
    writer.AppendFileDescriptor(document.get());
    Answer(answer);
  } else {
    NotDrawn("there was no room for its pages");
  }
}

void PrintDialog::Answer(dbus::MethodCall& answer) {
  desktop_->CallMethodWithErrorResponse(
      &answer, kLongest,
      base::BindOnce(&PrintDialog::OnNext, weak_factory_.GetWeakPtr()));
}

void PrintDialog::OnNext(dbus::Response* response, dbus::ErrorResponse* error) {
  if (!page_) {
    // `OnEnd` told it first.
    return;
  }
  std::optional<PrintStep> step;
  if (response) {
    dbus::MessageReader reader(response);
    step = ReadPrintStep(reader);
  }
  if (step) {
    Do(*std::move(step));
  } else if (TimedOut(error)) {
    AskNext();
  } else {
    LOG(ERROR) << "domicile: the desktop stopped printing a page: "
               << (response ? "its reply has another shape" : Reason(error));
    Do(PrintEnd::kFailed);
  }
}

void PrintDialog::OnEnd(dbus::Response* response, dbus::ErrorResponse* error) {
  if (!page_) {
    // `OnNext` told it first.
    return;
  }
  uint32_t what = 0;
  std::optional<PrintEnd> end;
  if (response && dbus::MessageReader(response).PopUint32(&what)) {
    end = EndOf(what);
  }
  if (end) {
    Do(*end);
  } else if (TimedOut(error)) {
    AskEnd();
  } else {
    // What is next fails too, or tells the end.
    LOG(ERROR) << "domicile: the desktop will not say when a print ends: "
               << (response ? "its reply has another shape" : Reason(error));
  }
}

void PrintDialog::Do(PrintStep step) {
  if (std::holds_alternative<PrintEnd>(step)) {
    // The desktop let the page go.
    page_.reset();
  }
  // A copy, as running it may destroy this.
  const Next next = next_;
  next.Run(std::move(step));
}

PrintDocuments::PrintDocuments(scoped_refptr<dbus::ObjectProxy> desktop,
                               Convert convert)
    : desktop_(std::move(desktop)), convert_(std::move(convert)) {
  desktop_->SetNameOwnerChangedCallback(base::BindRepeating(
      &PrintDocuments::OnOwnerChanged, weak_factory_.GetWeakPtr()));
  desktop_->WaitForServiceToBeAvailable(
      base::BindOnce(&PrintDocuments::OnAvailable, weak_factory_.GetWeakPtr()));
}

PrintDocuments::~PrintDocuments() = default;

void PrintDocuments::OnOwnerChanged(const std::string& old_owner,
                                    const std::string& new_owner) {
  if (!new_owner.empty()) {
    Ask();
  }
}

void PrintDocuments::OnAvailable(bool available) {
  if (available) {
    Ask();
  } else {
    LOG(ERROR) << "domicile: no session bus, so print dialogs show no pages";
  }
}

void PrintDocuments::Ask() {
  if (busy_) {
    return;
  }
  busy_ = true;
  dbus::MethodCall ask(kInterface, kNextDocument);
  desktop_->CallMethodWithErrorResponse(
      &ask, kLongest,
      base::BindOnce(&PrintDocuments::OnDocument, weak_factory_.GetWeakPtr()));
}

void PrintDocuments::OnDocument(dbus::Response* response,
                                dbus::ErrorResponse* error) {
  uint32_t id = 0;
  base::ScopedFD pdf;
  uint32_t width = 0;
  uint32_t height = 0;
  uint32_t dpi = 0;
  if (!response) {
    busy_ = false;
    if (TimedOut(error)) {
      Ask();
      return;
    }
    // Asked again when the desktop comes back to the bus.
    LOG(ERROR) << "domicile: print dialogs show no pages: " << Reason(error);
    return;
  }
  dbus::MessageReader reader(response);
  std::optional<gfx::Size> page;
  if (reader.PopUint32(&id) && reader.PopFileDescriptor(&pdf) &&
      reader.PopUint32(&width) && reader.PopUint32(&height) &&
      reader.PopUint32(&dpi) && !reader.HasMoreData()) {
    page = SizeOf(width, height);
  }
  if (!page || dpi == 0 || !base::IsValueInRangeForNumericType<int>(dpi)) {
    busy_ = false;
    LOG(ERROR) << "domicile: print dialogs show no pages: the desktop's "
                  "document has another shape";
    return;
  }
  base::ThreadPool::PostTaskAndReplyWithResult(
      FROM_HERE, {base::MayBlock(), base::TaskPriority::USER_VISIBLE},
      base::BindOnce(&ContentsOf, std::move(pdf)),
      base::BindOnce(&PrintDocuments::OnRead, weak_factory_.GetWeakPtr(), id,
                     *page, static_cast<int>(dpi)));
}

void PrintDocuments::OnRead(uint32_t id,
                            gfx::Size page,
                            int dpi,
                            std::optional<std::string> pdf) {
  if (pdf) {
    convert_.Run(PrintDocument{*std::move(pdf), page, dpi},
                 base::BindOnce(&PrintDocuments::OnConverted,
                                weak_factory_.GetWeakPtr(), id));
  } else {
    SendRaster(id, base::ScopedFD());
  }
}

void PrintDocuments::OnConverted(uint32_t id,
                                 base::ReadOnlySharedMemoryRegion raster) {
  if (raster.IsValid()) {
    WriteFile(std::move(raster),
              base::BindOnce(&PrintDocuments::SendRaster,
                             weak_factory_.GetWeakPtr(), id));
  } else {
    SendRaster(id, base::ScopedFD());
  }
}

void PrintDocuments::SendRaster(uint32_t id, base::ScopedFD raster) {
  if (raster.is_valid()) {
    dbus::MethodCall converted(kInterface, kConverted);
    dbus::MessageWriter writer(&converted);
    writer.AppendUint32(id);
    writer.AppendFileDescriptor(raster.get());
    Tell(*desktop_, converted);
  } else {
    dbus::MethodCall failed(kInterface, kNotConverted);
    dbus::MessageWriter writer(&failed);
    writer.AppendUint32(id);
    writer.AppendString("the PDF could not be drawn");
    Tell(*desktop_, failed);
  }
  busy_ = false;
  Ask();
}

std::optional<PrintStep> ReadPrintStep(dbus::MessageReader& reader) {
  uint32_t what = 0;
  uint32_t width = 0;
  uint32_t height = 0;
  PrintLayout layout;
  dbus::MessageReader pages(nullptr);
  if (!reader.PopUint32(&what) || !reader.PopUint32(&width) ||
      !reader.PopUint32(&height) || !reader.PopBool(&layout.landscape) ||
      !reader.PopArray(&pages) || reader.HasMoreData()) {
    return std::nullopt;
  }
  while (pages.HasMoreData()) {
    dbus::MessageReader range(nullptr);
    PrintPageRange& read = layout.pages.emplace_back();
    if (!pages.PopStruct(&range) || !range.PopUint32(&read.first) ||
        !range.PopUint32(&read.last)) {
      return std::nullopt;
    }
  }
  switch (what) {
    case kDraw: {
      const std::optional<gfx::Size> paper = SizeOf(width, height);
      if (!paper) {
        return std::nullopt;
      }
      layout.paper = *paper;
      return layout;
    }
    default:
      return EndOf(what);
  }
}

}  // namespace domicile
