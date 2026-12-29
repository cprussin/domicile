// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_PAGE_PRINT_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_PAGE_PRINT_H_

#include <cstdint>
#include <string>

#include "base/memory/read_only_shared_memory_region.h"
#include "base/memory/weak_ptr.h"
#include "base/unguessable_token.h"
#include "components/domicile/browser/print_portal.h"
#include "components/printing/common/print.mojom.h"
#include "components/services/print_compositor/public/mojom/print_compositor.mojom.h"
#include "content/public/browser/web_contents_observer.h"
#include "content/public/browser/web_contents_user_data.h"
#include "mojo/public/cpp/bindings/associated_receiver.h"
#include "mojo/public/cpp/bindings/associated_remote.h"

namespace printing {
class PrintCompositeClient;
}  // namespace printing

namespace domicile {

// A page being printed, drawn as a PDF for each layout the desktop's print
// dialog asks for. It stands where Chrome's Print Preview page does
// (printing::PrintPreviewUI), with the desktop's dialog in place of
// chrome://print. Gone with the print, the frame it prints or its page.
class PagePrint : public content::WebContentsUserData<PagePrint>,
                  public content::WebContentsObserver,
                  public printing::mojom::PrintPreviewUI {
 public:
  PagePrint(const PagePrint&) = delete;
  PagePrint& operator=(const PagePrint&) = delete;
  ~PagePrint() override;

  // Makes every page print this way. Once.
  static void Install();

  // Starts printing `page`, which asked its PrintViewManager to.
  static void Start(content::WebContents& page,
                    const printing::mojom::RequestPrintPreviewParams& params,
                    bool is_pdf);

  // Whether `page` need not finish drawing `request` for `print`.
  static bool IsOver(content::WebContents& page,
                     const base::UnguessableToken& print,
                     int32_t request);

 private:
  friend class content::WebContentsUserData<PagePrint>;

  // What the page's renderer is doing for the desktop.
  enum class Drawing {
    kNone,
    // Drawing the pages.
    kPages,
    // They are drawn, and being joined into one PDF.
    kDocument,
  };

  PagePrint(content::WebContents* page,
            content::RenderFrameHost& frame,
            bool selection_only,
            bool is_pdf);

  // content::WebContentsObserver:
  void RenderFrameDeleted(content::RenderFrameHost* frame) override;
  void DidFinishNavigation(content::NavigationHandle* navigation) override;
  void WebContentsDestroyed() override;

  // printing::mojom::PrintPreviewUI:
  void SetOptionsFromDocument(
      printing::mojom::OptionsFromDocumentParamsPtr params,
      int32_t request) override;
  void DidPrepareDocumentForPreview(int32_t cookie, int32_t request) override;
  void DidPreviewPage(printing::mojom::DidPreviewPageParamsPtr params,
                      int32_t request) override;
  void MetafileReadyForPrinting(
      printing::mojom::DidPreviewDocumentParamsPtr params,
      int32_t request) override;
  void PrintPreviewFailed(int32_t cookie, int32_t request) override;
  void PrintPreviewCancelled(int32_t cookie, int32_t request) override;
  void PrinterSettingsInvalid(int32_t cookie, int32_t request) override;
  void DidGetDefaultPageLayout(
      printing::mojom::PageSizeMarginsPtr layout_in_points,
      const gfx::RectF& printable_area_in_points,
      bool all_pages_have_custom_size,
      bool all_pages_have_custom_orientation,
      int32_t request) override;
  void DidStartPreview(printing::mojom::DidStartPreviewParamsPtr params,
                       int32_t request) override;

  // The desktop's dialog wants `step` next.
  void Do(PrintStep step);
  void Draw(const PrintLayout& layout);
  void OnPrepared(int32_t request,
                  printing::mojom::PrintCompositor::Status status);
  void OnPageComposited(int32_t request,
                        printing::mojom::PrintCompositor::Status status,
                        base::ReadOnlySharedMemoryRegion page);
  void OnDocumentComposited(int32_t request,
                            printing::mojom::PrintCompositor::Status status,
                            base::ReadOnlySharedMemoryRegion document);
  // What joins this drawing's pages, or null once it is gone.
  printing::PrintCompositeClient* Joiner() const;
  // The drawing `request` is failed for `why`, unless it is over.
  void Fail(int32_t request, const std::string& why);
  // Ends the print and this.
  void End();

  const content::GlobalRenderFrameHostId frame_;
  const bool selection_only_;
  const bool is_pdf_;
  // Names this to the renderer.
  const base::UnguessableToken id_ = base::UnguessableToken::Create();
  // The last drawing's number, from 0.
  int32_t request_ = -1;
  Drawing drawing_ = Drawing::kNone;
  // Whose PrintCompositeClient joins this drawing's pages.
  base::WeakPtr<content::WebContents> joined_by_;
  mojo::AssociatedRemote<printing::mojom::PrintRenderFrame> renderer_;
  mojo::AssociatedReceiver<printing::mojom::PrintPreviewUI> receiver_{this};
  PrintDialog dialog_;
  base::WeakPtrFactory<PagePrint> weak_factory_{this};

  WEB_CONTENTS_USER_DATA_KEY_DECL();
};

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_PAGE_PRINT_H_
