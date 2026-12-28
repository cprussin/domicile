// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/picker_turns.h"

#include <utility>

#include "base/check.h"
#include "base/functional/bind.h"
#include "base/location.h"
#include "base/memory/ptr_util.h"
#include "base/task/sequenced_task_runner.h"

namespace domicile {

PickerTurns::Turn::Turn(PickerTurns& turns, base::OnceClosure open)
    : turns_(turns), open_(std::move(open)) {}

PickerTurns::Turn::~Turn() {
  turns_->Leave(*this);
}

PickerTurns::PickerTurns() = default;

PickerTurns::~PickerTurns() {
  CHECK(line_.empty());
}

std::unique_ptr<PickerTurns::Turn> PickerTurns::Wait(base::OnceClosure open) {
  std::unique_ptr<Turn> turn =
      base::WrapUnique(new Turn(*this, std::move(open)));
  line_.push_back(turn.get());
  PostOpenFirst();
  return turn;
}

void PickerTurns::Leave(Turn& turn) {
  line_.remove(&turn);
  PostOpenFirst();
}

void PickerTurns::OpenFirst() {
  if (!line_.empty() && line_.front()->open_) {
    std::move(line_.front()->open_).Run();
  }
}

void PickerTurns::PostOpenFirst() {
  base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
      FROM_HERE,
      base::BindOnce(&PickerTurns::OpenFirst, weak_factory_.GetWeakPtr()));
}

}  // namespace domicile
