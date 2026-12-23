// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_shell_package.h"

#include <string>
#include <vector>

#include "base/functional/bind.h"
#include "base/logging.h"
#include "chrome/browser/domicile/domicile_browser_windows.h"
#include "components/domicile/browser/shell_origin.h"
#include "components/domicile/browser/shell_package.h"
#include "components/domicile/browser/shell_source.h"
#include "content/public/browser/browser_thread.h"
#include "content/public/browser/document_user_data.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/weak_document_ptr.h"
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

// Whether `page` is the one the shell's window shows. A window a shell's page
// opened has the shell's origin too, and can outlive the shell.
bool IsTheDesktop(content::RenderFrameHost& page) {
  return content::WebContents::FromRenderFrameHost(&page) ==
         DeskShellContents();
}

// What a window a shell's page opened is: a package that lists nothing.
wire::ShellPackage OpenedWindow() {
  wire::ShellPackage nothing;
  nothing.spec = "a window the shell opened";
  nothing.permissions = std::vector<wire::Permission>();
  return nothing;
}

bool MayFrameReadFiles(content::RenderFrameHost& frame) {
  return IsShellPage(*frame.GetOutermostMainFrame()) &&
         ShellMay(frame, wire::Permission::kFiles);
}

}  // namespace

std::optional<wire::ShellPackage> ShellPackageOf(
    content::RenderFrameHost& frame) {
  CHECK_CURRENTLY_ON(content::BrowserThread::UI);
  content::RenderFrameHost* page = frame.GetOutermostMainFrame();
  return IsTheDesktop(*page)
             ? PinnedShellPackage::GetOrCreateForCurrentDocument(page)
                   ->package()
             : OpenedWindow();
}

bool ShellMay(content::RenderFrameHost& frame, wire::Permission permission) {
  const std::optional<std::string> refusal =
      ShellRefusal(ShellPackageOf(frame), permission);
  if (refusal.has_value()) {
    LOG(ERROR) << "domicile: refused what a shell asked: " << *refusal << ".";
  }
  return !refusal.has_value();
}

base::RepeatingCallback<bool(wire::Permission)> WhatTheShellMayDo(
    content::RenderFrameHost& frame) {
  return base::BindRepeating(
      [](const content::WeakDocumentPtr& shell, wire::Permission permission) {
        content::RenderFrameHost* page = shell.AsRenderFrameHostIfValid();
        return page != nullptr && ShellMay(*page, permission);
      },
      frame.GetWeakDocumentPtr());
}

bool ShellIsTold(content::RenderFrameHost& frame, wire::Permission permission) {
  const std::optional<std::string> refusal =
      ShellRefusal(ShellPackageOf(frame), permission);
  if (refusal.has_value()) {
    LOG(INFO) << "domicile: a shell is told less: " << *refusal
              << " to hear more.";
  }
  return !refusal.has_value();
}

base::RepeatingCallback<bool()> MayPageReadFiles(int process_id,
                                                 int frame_id) {
  return base::BindRepeating(
      [](int process_id, int frame_id) {
        content::RenderFrameHost* page =
            content::RenderFrameHost::FromID(process_id, frame_id);
        return page != nullptr && MayFrameReadFiles(*page);
      },
      process_id, frame_id);
}

base::RepeatingCallback<bool()> MayNavigationReadFiles(
    content::FrameTreeNodeId frame) {
  return base::BindRepeating(
      [](content::FrameTreeNodeId frame) {
        content::WebContents* contents =
            content::WebContents::FromFrameTreeNodeId(frame);
        return contents != nullptr &&
               MayFrameReadFiles(*contents->GetPrimaryMainFrame());
      },
      frame);
}

void PinShellPage() {
  CHECK_CURRENTLY_ON(content::BrowserThread::UI);
  content::WebContents* shell = DeskShellContents();
  if (shell != nullptr && IsShellPage(*shell->GetPrimaryMainFrame())) {
    ShellPackageOf(*shell->GetPrimaryMainFrame());
  }
}

}  // namespace domicile
