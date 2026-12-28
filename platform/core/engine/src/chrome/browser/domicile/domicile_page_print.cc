// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_page_print.h"

#include <algorithm>
#include <utility>
#include <variant>

#include "base/check.h"
#include "base/functional/bind.h"
#include "base/logging.h"
#include "base/no_destructor.h"
#include "base/strings/to_string.h"
#include "base/strings/utf_string_conversions.h"
#include "base/values.h"
#include "chrome/browser/printing/print_preview_dialog_controller.h"
#include "chrome/browser/printing/print_view_manager.h"
#include "components/domicile/browser/print_settings.h"
#include "components/printing/browser/print_composite_client.h"
#include "content/public/browser/navigation_handle.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/web_contents.h"
#include "mojo/public/cpp/bindings/callback_helpers.h"
#include "printing/printing_utils.h"
#include "third_party/blink/public/common/associated_interfaces/associated_interface_provider.h"
#include "ui/accessibility/ax_tree_update.h"

namespace domicile {

namespace {

using CompositorStatus = printing::mojom::PrintCompositor::Status;

// Runs in place of Chrome's Print Preview dialog.
class DesktopPresenter final
    : public printing::PrintPreviewDialogController::Presenter {
 public:
  void PrintPreview(content::WebContents& page,
                    const printing::mojom::RequestPrintPreviewParams& params,
                    bool is_pdf) override {
    PagePrint::Start(page, params, is_pdf);
  }

  bool ShouldCancelRequest(content::WebContents& page,
                           const base::UnguessableToken& print,
                           int32_t request) override {
    return PagePrint::IsOver(page, print, request);
  }
};

// Whose PrintCompositeClient joins what `frame` draws in `page`. Chromium asks
// a <webview>'s frames in other processes to draw through the shell's client,
// so a page with any needs that one, or it waits for them forever. The others
// keep their own, which names the PDF after the page.
content::WebContents& JoinerFor(content::WebContents& page,
                                content::RenderFrameHost& frame) {
  bool apart = false;
  frame.ForEachRenderFrameHost([&](content::RenderFrameHost* inner) {
    apart |= inner->GetSiteInstance() != frame.GetSiteInstance();
  });
  content::WebContents* const shell = page.GetOutermostWebContents();
  return apart && printing::PrintCompositeClient::FromWebContents(shell)
             ? *shell
             : page;
}

}  // namespace

PagePrint::PagePrint(content::WebContents* page,
                     content::RenderFrameHost& frame,
                     bool selection_only,
                     bool is_pdf)
    : content::WebContentsUserData<PagePrint>(*page),
      content::WebContentsObserver(page),
      frame_(frame.GetGlobalId()),
      selection_only_(selection_only),
      is_pdf_(is_pdf),
      dialog_(DesktopPrintProxy(),
              base::UTF16ToUTF8(page->GetTitle()),
              // `dialog_` goes with this.
              base::BindRepeating(&PagePrint::Do, base::Unretained(this))) {
  frame.GetRemoteAssociatedInterfaces()->GetInterface(&renderer_);
  renderer_->SetPrintPreviewUI(receiver_.BindNewEndpointAndPassRemote());
}

PagePrint::~PagePrint() = default;

// static
void PagePrint::Install() {
  static base::NoDestructor<DesktopPresenter> presenter;
  printing::PrintPreviewDialogController::SetPresenter(presenter.get());
}

// static
void PagePrint::Start(content::WebContents& page,
                      const printing::mojom::RequestPrintPreviewParams& params,
                      bool is_pdf) {
  auto* const manager = printing::PrintViewManager::FromWebContents(&page);
  // Without a frame, a renderer asked out of turn.
  if (manager && manager->print_preview_rfh() && !FromWebContents(&page)) {
    CreateForWebContents(&page, *manager->print_preview_rfh(),
                         params.selection_only, is_pdf);
  }
}

// static
bool PagePrint::IsOver(content::WebContents& page,
                       const base::UnguessableToken& print,
                       int32_t request) {
  const PagePrint* const printing = FromWebContents(&page);
  return !printing || printing->id_ != print || printing->request_ != request;
}

void PagePrint::RenderFrameDeleted(content::RenderFrameHost* frame) {
  if (frame->GetGlobalId() == frame_) {
    End();
  }
}

void PagePrint::DidFinishNavigation(content::NavigationHandle* navigation) {
  if (navigation->IsInPrimaryMainFrame() && navigation->HasCommitted() &&
      !navigation->IsSameDocument()) {
    End();
  }
}

void PagePrint::WebContentsDestroyed() {
  End();
}

void PagePrint::SetOptionsFromDocument(
    printing::mojom::OptionsFromDocumentParamsPtr params,
    int32_t request) {}

void PagePrint::DidPrepareDocumentForPreview(int32_t cookie, int32_t request) {
  if (request != request_ || drawing_ != Drawing::kPages) {
    return;
  }
  content::RenderFrameHost& frame = *content::RenderFrameHost::FromID(frame_);
  joined_by_ = JoinerFor(*web_contents(), frame).GetWeakPtr();
  auto* const client = Joiner();
  CHECK(client);
  if (!client->GetIsDocumentConcurrentlyComposited(cookie)) {
    client->PrepareToCompositeDocument(
        cookie, frame,
        mojo::WrapCallbackWithDefaultInvokeIfNotRun(
            base::BindOnce(&PagePrint::OnPrepared, weak_factory_.GetWeakPtr(),
                           request),
            CompositorStatus::kCompositingFailure));
  }
}

void PagePrint::DidPreviewPage(printing::mojom::DidPreviewPageParamsPtr params,
                               int32_t request) {
  if (request == request_ && drawing_ == Drawing::kPages &&
      params->content->metafile_data_region.IsValid()) {
    auto* const client = Joiner();
    if (!client) {
      Fail(request, "what joins its pages is gone");
      return;
    }
    client->CompositePage(
        params->document_cookie, content::RenderFrameHost::FromID(frame_),
        *params->content,
        mojo::WrapCallbackWithDefaultInvokeIfNotRun(
            base::BindOnce(&PagePrint::OnPageComposited,
                           weak_factory_.GetWeakPtr(), request),
            CompositorStatus::kCompositingFailure,
            base::ReadOnlySharedMemoryRegion()));
  }
}

void PagePrint::MetafileReadyForPrinting(
    printing::mojom::DidPreviewDocumentParamsPtr params,
    int32_t request) {
  if (request != request_ || drawing_ != Drawing::kPages) {
    return;
  }
  if (params->expected_pages_count == 0) {
    receiver_.ReportBadMessage("Invalid page count for a print's document");
    return;
  }
  auto composited = mojo::WrapCallbackWithDefaultInvokeIfNotRun(
      base::BindOnce(&PagePrint::OnDocumentComposited,
                     weak_factory_.GetWeakPtr(), request),
      CompositorStatus::kCompositingFailure,
      base::ReadOnlySharedMemoryRegion());
  const base::ReadOnlySharedMemoryRegion& document =
      params->content->metafile_data_region;
  // A PDF's plugin draws all of it at once. Another page's come one at a time.
  if (is_pdf_ && document.IsValid() &&
      printing::LooksLikePdf(
          document.MapAt(0, std::min<size_t>(1024, document.GetSize()))
              .GetMemoryAsSpan<const uint8_t>())) {
    auto* const client =
        printing::PrintCompositeClient::FromWebContents(web_contents());
    CHECK(client);
    drawing_ = Drawing::kDocument;
    client->CompositeDocument(
        params->document_cookie, *content::RenderFrameHost::FromID(frame_),
        *params->content, /*is_pdf=*/true, ui::AXTreeUpdate(),
        printing::mojom::GenerateDocumentOutline::kNone, std::move(composited));
  } else if (auto* const client = Joiner();
             !is_pdf_ && client &&
             client->GetIsDocumentConcurrentlyComposited(
                 params->document_cookie)) {
    drawing_ = Drawing::kDocument;
    client->FinishDocumentComposition(params->document_cookie,
                                      params->expected_pages_count,
                                      std::move(composited));
  } else {
    Fail(request, "the page gave no pages");
  }
}

void PagePrint::PrintPreviewFailed(int32_t cookie, int32_t request) {
  Fail(request, "the page could not be drawn");
}

void PagePrint::PrintPreviewCancelled(int32_t cookie, int32_t request) {
  Fail(request, "the page stopped drawing");
}

void PagePrint::PrinterSettingsInvalid(int32_t cookie, int32_t request) {
  // `request` is the last drawing's, as the renderer read none for this one.
  Fail(request_, "the page cannot be drawn on this paper");
}

void PagePrint::DidGetDefaultPageLayout(
    printing::mojom::PageSizeMarginsPtr layout_in_points,
    const gfx::RectF& printable_area_in_points,
    bool all_pages_have_custom_size,
    bool all_pages_have_custom_orientation,
    int32_t request) {}

void PagePrint::DidStartPreview(
    printing::mojom::DidStartPreviewParamsPtr params,
    int32_t request) {}

void PagePrint::Do(PrintStep step) {
  if (const auto* const layout = std::get_if<PrintLayout>(&step)) {
    Draw(*layout);
  } else {
    End();
  }
}

void PagePrint::Draw(const PrintLayout& layout) {
  ++request_;
  drawing_ = Drawing::kPages;
  PrintDrawing drawing;
  drawing.print = id_;
  drawing.request = request_;
  drawing.selection_only = selection_only_;
  drawing.is_pdf = is_pdf_;
  base::DictValue settings = PrintSettingsFor(layout, drawing);
  renderer_->PrintPreview(settings.Clone());
  // The renderer reads them back from the manager as it starts.
  printing::PrintViewManager::FromWebContents(web_contents())
      ->AppendPrintPreviewSettings(std::move(settings), is_pdf_);
}

void PagePrint::OnPrepared(int32_t request, CompositorStatus status) {
  if (status != CompositorStatus::kSuccess) {
    Fail(request, "its pages could not be joined: " + base::ToString(status));
  }
}

void PagePrint::OnPageComposited(int32_t request,
                                 CompositorStatus status,
                                 base::ReadOnlySharedMemoryRegion page) {
  if (status != CompositorStatus::kSuccess) {
    Fail(request,
         "one of its pages could not be drawn: " + base::ToString(status));
  }
}

void PagePrint::OnDocumentComposited(
    int32_t request,
    CompositorStatus status,
    base::ReadOnlySharedMemoryRegion document) {
  if (status != CompositorStatus::kSuccess || !document.IsValid()) {
    Fail(request, "its pages could not be joined: " + base::ToString(status));
  } else if (request == request_ && drawing_ == Drawing::kDocument) {
    drawing_ = Drawing::kNone;
    dialog_.Drawn(std::move(document));
  }
}

printing::PrintCompositeClient* PagePrint::Joiner() const {
  return joined_by_ ? printing::PrintCompositeClient::FromWebContents(
                          joined_by_.get())
                    : nullptr;
}

void PagePrint::Fail(int32_t request, const std::string& why) {
  if (request == request_ && drawing_ != Drawing::kNone) {
    drawing_ = Drawing::kNone;
    LOG(ERROR) << "domicile: a page was not drawn for its print: " << why;
    dialog_.NotDrawn(why);
  }
}

void PagePrint::End() {
  content::WebContents& page = GetWebContents();
  // Destroys this.
  page.RemoveUserData(UserDataKey());
  // The page hears `afterprint`, and its `window.print()` returns.
  if (auto* const manager =
          printing::PrintViewManager::FromWebContents(&page)) {
    manager->PrintPreviewDone();
  }
}

WEB_CONTENTS_USER_DATA_KEY_IMPL(PagePrint);

}  // namespace domicile
