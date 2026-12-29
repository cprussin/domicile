// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_MESSAGE_BOXES_H_
#define COMPONENTS_DOMICILE_BROWSER_MESSAGE_BOXES_H_

#include <deque>
#include <string>

#include "base/functional/callback.h"
#include "base/types/expected.h"
#include "components/domicile/browser/electron_app.h"

namespace domicile {

// The message boxes an Electron app asks over one window, which shows them one
// at a time, first asked first. See "Desktop pieces" in
// docs/architecture/ELECTRON-APPS.md.
class MessageBoxes {
 public:
  // The button pressed, and whether the checkbox was checked.
  using Answered = base::OnceCallback<void(int, bool)>;

  MessageBoxes();
  MessageBoxes(MessageBoxes&&);
  MessageBoxes& operator=(MessageBoxes&&);
  ~MessageBoxes();

  bool empty() const { return asked_.empty(); }

  // Asks `box` after any asked before it. Returns whether it shows now.
  bool Ask(ElectronDeskMessageBox box, Answered answered);

  // The box that shows as the shell lists it: its JSON with an `id`, a number
  // from 1 no other box of the window has. Empty for none.
  std::string Shown() const;

  // Takes the box that shows, answered with button `response`, so the next
  // one shows. Returns where the answer goes, or why it is no answer to that
  // box: it is to another box, `box` being the `id` it was listed with or 0
  // for whichever shows, or to a button the box doesn't have.
  base::expected<Answered, std::string> Answer(int box, int response);

  // Takes the box the app numbered `box`, whether it shows or waits its turn.
  // Returns what answers it with its cancel button, or null when it was
  // answered already.
  base::OnceClosure Close(int box);

  // Answers every box with its cancel button, as its window closed.
  void Cancel();

 private:
  struct Asked {
    int id;
    ElectronDeskMessageBox box;
    Answered answered;
  };
  std::deque<Asked> asked_;
  int next_id_ = 1;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_MESSAGE_BOXES_H_
