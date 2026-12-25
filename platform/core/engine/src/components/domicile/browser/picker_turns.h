// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_PICKER_TURNS_H_
#define COMPONENTS_DOMICILE_BROWSER_PICKER_TURNS_H_

#include <list>
#include <memory>

#include "base/functional/callback.h"
#include "base/memory/raw_ptr.h"
#include "base/memory/raw_ref.h"
#include "base/memory/weak_ptr.h"

namespace domicile {

// Opens the pages' screen share pickers one at a time.
//
// The desktop's portal takes one D-Bus connection for one app, and cancels a
// cast asked for while its app's picker is up. Every page of the engine is on
// one connection, so a second page's picker waits here for the first to close.
class PickerTurns {
 public:
  // A page's place in line. Destroying it lets the next picker open.
  class Turn {
   public:
    Turn(const Turn&) = delete;
    Turn& operator=(const Turn&) = delete;

    ~Turn();

   private:
    friend class PickerTurns;

    Turn(PickerTurns& turns, base::OnceClosure open);

    const raw_ref<PickerTurns> turns_;
    // Null once it ran.
    base::OnceClosure open_;
  };

  PickerTurns();

  PickerTurns(const PickerTurns&) = delete;
  PickerTurns& operator=(const PickerTurns&) = delete;

  // Outlives every turn.
  ~PickerTurns();

  // Runs `open` from a posted task once every turn before this one is gone,
  // unless this one goes first.
  std::unique_ptr<Turn> Wait(base::OnceClosure open);

 private:
  void Leave(Turn& turn);
  void OpenFirst();
  // Posted: a turn may go inside its owner's destructor.
  void PostOpenFirst();

  std::list<raw_ptr<Turn>> line_;
  base::WeakPtrFactory<PickerTurns> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_PICKER_TURNS_H_
