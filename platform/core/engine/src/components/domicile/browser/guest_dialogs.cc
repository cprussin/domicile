// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/guest_dialogs.h"

#include <utility>

#include "base/functional/bind.h"

namespace domicile {

GuestDialogs::GuestDialogs() = default;

GuestDialogs::~GuestDialogs() = default;

bool GuestDialogs::Open(std::optional<Shown> shown, Closed closed, Show show) {
  return OpenAs(/*unload=*/false, std::move(shown), std::move(closed),
                std::move(show));
}

bool GuestDialogs::OpenUnload(std::optional<Shown> shown,
                              Closed closed,
                              Show show) {
  return OpenAs(/*unload=*/true, std::move(shown), std::move(closed),
                std::move(show));
}

bool GuestDialogs::OpenAs(bool unload,
                          std::optional<Shown> shown,
                          Closed closed,
                          Show show) {
  if (open_) {
    return false;
  }
  open_ = std::move(closed);
  shown_ = std::move(shown);
  unload_ = unload;
  ++open_id_;
  std::move(show).Run(base::BindOnce(&GuestDialogs::Answered,
                                     weak_factory_.GetWeakPtr(), open_id_));
  return true;
}

bool GuestDialogs::IsAskingToUnload() const {
  return open_ && unload_;
}

bool GuestDialogs::Answer(bool accepted, const std::u16string& user_input) {
  if (!open_) {
    return false;
  }
  shown_.reset();
  std::move(open_).Run(accepted, user_input);
  return true;
}

void GuestDialogs::Answered(int id,
                            bool accepted,
                            const std::u16string& user_input) {
  if (id == open_id_) {
    Answer(accepted, user_input);
  }
}

}  // namespace domicile
