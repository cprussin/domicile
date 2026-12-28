// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_file_dialogs.h"

#include <memory>
#include <optional>
#include <string>
#include <vector>

#include "base/files/file_path.h"
#include "base/functional/bind.h"
#include "base/logging.h"
#include "base/memory/scoped_refptr.h"
#include "base/no_destructor.h"
#include "components/domicile/browser/file_choice.h"
#include "components/domicile/browser/portal_file_chooser.h"
#include "components/domicile/browser/web_view_guest.h"
#include "components/domicile/mojom/web_view_guest.mojom.h"
#include "content/public/browser/web_contents.h"
#include "ui/shell_dialogs/select_file_dialog.h"
#include "ui/shell_dialogs/select_file_dialog_factory.h"
#include "ui/shell_dialogs/select_file_policy.h"
#include "ui/shell_dialogs/selected_file_info.h"

namespace domicile {
namespace {

// A file dialog answered by the shell. See UseTheShellForFileDialogs.
class ShellFileDialog : public ui::SelectFileDialog {
 public:
  ShellFileDialog(Listener* listener,
                  std::unique_ptr<ui::SelectFilePolicy> policy)
      : ui::SelectFileDialog(listener, std::move(policy)) {}

  // ui::BaseShellDialog:
  bool IsRunning(gfx::NativeWindow owning_window) const override {
    return asking_;
  }
  void ListenerDestroyed() override {
    listener_ = nullptr;
    // A page that went away with its picker up.
    if (guest_) {
      guest_->WithdrawFiles(asked_);
    }
  }

 protected:
  // ui::SelectFileDialog:
  void SelectFileImpl(Type type,
                      const std::u16string& title,
                      const base::FilePath& default_path,
                      const FileTypeInfo* file_types,
                      int file_type_index,
                      const base::FilePath::StringType& default_extension,
                      gfx::NativeWindow owning_window,
                      const GURL* caller) override {
    const mojom::WebViewFileChooserMode mode = ModeForDialog(type);
    // Without a policy there is no source page, so treat it as in no
    // <webview>.
    WebViewGuest* guest =
        WebViewGuest::Around(select_file_policy() == nullptr
                                 ? nullptr
                                 : select_file_policy()->GetSourceContents());
    if (guest == nullptr) {
      // The shell's own page: no element to ask, so the desktop's file
      // picker is. It answers after SelectFile returns, as a dialog must.
      LOG(INFO) << "domicile: a file dialog for a page in no <webview> asked "
                   "the desktop's FileChooser portal.";
      asking_ = true;
      AskThePortalForFiles(mode, DialogExtensions(file_types), default_path,
                           base::BindOnce(&ShellFileDialog::Answered,
                                          base::WrapRefCounted(this), mode,
                                          file_type_index));
      return;
    }
    // Logged before asking so it appears even if the shell never answers.
    // The save-picker guard greps for it.
    LOG(INFO) << "domicile: a file dialog asked the shell instead of drawing.";
    asking_ = true;
    // With no shell to show Domicile's own screen over, the answer comes inside
    // ChooseFiles, and a listener that deletes itself on it drops the last
    // reference to this.
    const scoped_refptr<ShellFileDialog> keep(this);
    guest_ = guest->GetWeakPtr();
    // A save has no choice of kind: the name the user types says it.
    const bool opens = mode == mojom::WebViewFileChooserMode::kOpen ||
                       mode == mojom::WebViewFileChooserMode::kOpenMultiple;
    asked_ = guest->ChooseFiles(
        mode, DialogExtensions(file_types),
        opens ? DialogTypes(file_types)
              : std::vector<mojom::WebViewFileTypePtr>(),
        default_path,
        base::BindOnce(&ShellFileDialog::Answered, base::WrapRefCounted(this),
                       mode, file_type_index));
  }
  bool HasMultipleFileTypeChoicesImpl() override { return false; }

 private:
  ~ShellFileDialog() override = default;

  // `file_type_index` is the kind the caller had selected. The shell offers no
  // other, and what saves a page reads the kind to save it as from it.
  void Answered(mojom::WebViewFileChooserMode mode,
                int file_type_index,
                std::optional<std::vector<base::FilePath>> paths) {
    asking_ = false;
    guest_ = nullptr;
    // The caller is gone, for example a page closed with its picker open.
    if (listener_ == nullptr) {
      return;
    }
    if (!paths.has_value()) {
      listener_->FileSelectionCanceled();
      return;
    }
    if (mode == mojom::WebViewFileChooserMode::kOpenMultiple) {
      std::vector<ui::SelectedFileInfo> files;
      for (const base::FilePath& path : *paths) {
        files.emplace_back(path);
      }
      listener_->MultiFilesSelected(files);
      return;
    }
    listener_->FileSelected(ui::SelectedFileInfo(paths->front()),
                            file_type_index);
  }

  bool asking_ = false;
  // The <webview> asked, and its number for the request.
  base::WeakPtr<WebViewGuest> guest_;
  int asked_ = 0;
};

class ShellFileDialogs : public ui::SelectFileDialogFactory {
 public:
  ShellFileDialogs() { RegisterAsDefault(); }

  ui::SelectFileDialog* Create(
      ui::SelectFileDialog::Listener* listener,
      std::unique_ptr<ui::SelectFilePolicy> policy) override {
    return new ShellFileDialog(listener, std::move(policy));
  }
};

}  // namespace

void UseTheShellForFileDialogs() {
  // The browser's default factory for the life of the process.
  static base::NoDestructor<ShellFileDialogs> factory;
}

}  // namespace domicile
