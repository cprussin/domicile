// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_shell_package.h"

#include "chrome/browser/ui/browser_window/public/browser_collection.h"
#include "chrome/browser/ui/browser_window/public/browser_window_interface.h"
#include "chrome/browser/ui/browser_window/public/global_browser_collection.h"
#include "components/domicile/browser/shell_origin.h"
#include "components/domicile/browser/shell_source.h"
#include "components/tabs/public/tab_interface.h"
#include "content/public/browser/browser_thread.h"
#include "content/public/browser/document_user_data.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/web_contents.h"

namespace domicile {
namespace {

// The package ShellSource had when it was made, for the life of a shell
// page's document.
class PinnedShellPackage final
    : public content::DocumentUserData<PinnedShellPackage> {
 public:
  ~PinnedShellPackage() override = default;

  const std::optional<wire::ShellPackage>& package() const { return package_; }

 private:
  friend class content::DocumentUserData<PinnedShellPackage>;

  explicit PinnedShellPackage(content::RenderFrameHost* page)
      : content::DocumentUserData<PinnedShellPackage>(page),
        package_(ShellSource::Get().Package()) {}

  const std::optional<wire::ShellPackage> package_;

  DOCUMENT_USER_DATA_KEY_DECL();
};

DOCUMENT_USER_DATA_KEY_IMPL(PinnedShellPackage);

bool IsShellPage(const content::RenderFrameHost& page) {
  return IsShellOrigin(page.GetLastCommittedOrigin());
}

// The page whose package `frame` has. The original opener is the browser's
// own record; `window.opener` is the pages' to change.
content::RenderFrameHost* PageOf(content::RenderFrameHost& frame) {
  content::RenderFrameHost* page = frame.GetOutermostMainFrame();
  content::WebContents* first =
      content::WebContents::FromRenderFrameHost(page)
          ->GetFirstWebContentsInLiveOriginalOpenerChain();
  return first != nullptr && IsShellPage(*first->GetPrimaryMainFrame())
             ? first->GetPrimaryMainFrame()
             : page;
}

}  // namespace

std::optional<wire::ShellPackage> ShellPackageOf(
    content::RenderFrameHost& frame) {
  CHECK_CURRENTLY_ON(content::BrowserThread::UI);
  return PinnedShellPackage::GetOrCreateForCurrentDocument(PageOf(frame))
      ->package();
}

void PinShellPages() {
  CHECK_CURRENTLY_ON(content::BrowserThread::UI);
  GlobalBrowserCollection::GetInstance()->ForEach(
      [](BrowserWindowInterface* browser) {
        tabs::TabInterface* tab = browser->GetActiveTabInterface();
        if (tab != nullptr &&
            IsShellPage(*tab->GetContents()->GetPrimaryMainFrame())) {
          ShellPackageOf(*tab->GetContents()->GetPrimaryMainFrame());
        }
        return true;
      },
      BrowserCollection::Order::kCreation);
}

}  // namespace domicile
