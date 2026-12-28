// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_GUEST_DIALOGS_H_
#define COMPONENTS_DOMICILE_BROWSER_GUEST_DIALOGS_H_

#include <optional>
#include <string>

#include "base/functional/callback.h"
#include "base/memory/weak_ptr.h"
#include "components/domicile/mojom/web_view_names.mojom-shared.h"

namespace domicile {

// The `alert()`, `confirm()`, `prompt()` or `beforeunload` question a guest's
// page has open, if any.
//
// The shell shows one dialog at a time. An answer the shell sends after the
// dialog was canceled, for example by a navigation, is ignored. See
// DialogRequested in components/domicile/mojom/web_view_guest.mojom.
class GuestDialogs {
 public:
  // OK or Cancel, and a prompt's text.
  using Closed =
      base::OnceCallback<void(bool accepted, const std::u16string& user_input)>;
  // Asks the shell; it runs the given callback with its answer.
  using Show = base::OnceCallback<void(Closed answer)>;
  // What the shell shows.
  struct Shown {
    mojom::WebViewDialogType type;
    std::u16string message;
    std::u16string default_prompt;
  };

  GuestDialogs();
  GuestDialogs(const GuestDialogs&) = delete;
  GuestDialogs& operator=(const GuestDialogs&) = delete;
  ~GuestDialogs();

  // Opens a dialog with `show`; the page gets its answer through `closed`.
  // `shown` is what the shell shows, or nothing when an Electron app answers
  // in its place. Returns false, and runs neither, when a dialog is already
  // open.
  bool Open(std::optional<Shown> shown, Closed closed, Show show);

  // The same, for a page's question whether to leave it.
  bool OpenUnload(std::optional<Shown> shown, Closed closed, Show show);

  // Whether an OpenUnload question waits for its answer.
  bool IsAskingToUnload() const;

  // Runs `leaves` if the open OpenUnload question, of which there must be one,
  // is answered with leaving, once the page has the answer.
  void WhenItLeaves(base::OnceClosure leaves);

  // The dialog the shell shows, or nothing when it shows none.
  const std::optional<Shown>& shown() const { return shown_; }

  // Answers the open dialog in the shell's place. Returns false when none is
  // open.
  bool Answer(bool accepted, const std::u16string& user_input);

 private:
  bool OpenAs(bool unload,
              std::optional<Shown> shown,
              Closed closed,
              Show show);
  void Answered(int id, bool accepted, const std::u16string& user_input);

  // The open dialog's page, or null.
  Closed open_;
  // See shown().
  std::optional<Shown> shown_;
  // Whether `open_` is OpenUnload's.
  bool unload_ = false;
  // See WhenItLeaves. Null for none.
  base::OnceClosure leaves_;
  // Numbers each dialog, so an answer to an earlier one is ignored.
  int open_id_ = 0;

  base::WeakPtrFactory<GuestDialogs> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_GUEST_DIALOGS_H_
