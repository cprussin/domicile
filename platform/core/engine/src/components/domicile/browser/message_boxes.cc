// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/message_boxes.h"

#include <algorithm>
#include <optional>
#include <utility>

#include "base/check.h"
#include "base/functional/bind.h"
#include "base/json/json_reader.h"
#include "base/json/json_writer.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "base/values.h"

namespace domicile {

MessageBoxes::MessageBoxes() = default;
MessageBoxes::MessageBoxes(MessageBoxes&&) = default;
MessageBoxes& MessageBoxes::operator=(MessageBoxes&&) = default;
MessageBoxes::~MessageBoxes() = default;

bool MessageBoxes::Ask(ElectronDeskMessageBox box, Answered answered) {
  const int id = next_id_++;
  std::optional<base::DictValue> listed = base::JSONReader::ReadDict(
      box.message_box, base::JSON_PARSE_CHROMIUM_EXTENSIONS);
  CHECK(listed.has_value()) << "an Electron message box is not a JSON object: "
                            << box.message_box;
  listed->Set("id", id);
  CHECK(base::JSONWriter::Write(*listed, &box.message_box));
  asked_.push_back(
      {.id = id, .box = std::move(box), .answered = std::move(answered)});
  return asked_.size() == 1;
}

std::string MessageBoxes::Shown() const {
  return asked_.empty() ? std::string() : asked_.front().box.message_box;
}

base::expected<MessageBoxes::Answered, std::string> MessageBoxes::Answer(
    int box,
    int response) {
  if (asked_.empty()) {
    return base::unexpected("it shows none");
  }
  Asked& shown = asked_.front();
  if (box != 0 && box != shown.id) {
    return base::unexpected(
        base::StrCat({"it shows box ", base::NumberToString(shown.id),
                      ", not box ", base::NumberToString(box)}));
  }
  if (response < 0 || response >= shown.box.buttons) {
    return base::unexpected(
        base::StrCat({"its box has no button ", base::NumberToString(response)}));
  }
  Answered answered = std::move(shown.answered);
  asked_.pop_front();
  return answered;
}

base::OnceClosure MessageBoxes::Close(int box) {
  auto closed = std::ranges::find(
      asked_, box, [](const Asked& asked) { return asked.box.box; });
  if (closed == asked_.end()) {
    return base::OnceClosure();
  }
  base::OnceClosure cancel = base::BindOnce(
      std::move(closed->answered), closed->box.cancel_id, /*checked=*/false);
  asked_.erase(closed);
  return cancel;
}

void MessageBoxes::Cancel() {
  // Out first: an answer's app may ask another.
  std::deque<Asked> asked = std::exchange(asked_, {});
  for (Asked& box : asked) {
    std::move(box.answered).Run(box.box.cancel_id, false);
  }
}

}  // namespace domicile
