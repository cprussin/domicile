// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/own_screen_queue.h"

#include <algorithm>
#include <utility>

namespace domicile {

OwnScreenQueue::OwnScreenQueue(bool locked) : locked_(locked) {}

OwnScreenQueue::~OwnScreenQueue() = default;

void OwnScreenQueue::AskForCompositor(OwnScreenQuestion question, Tell tell) {
  // The last one is destroyed once the queue has let go of it. See
  // StopAskingForSite.
  const std::optional<Waiting> last = std::exchange(
      compositor_, Waiting{std::move(question), std::move(tell)});
}

void OwnScreenQueue::TakeBack(std::string_view ask) {
  if (compositor_ && compositor_->question.ask == ask) {
    // Destroyed once the queue has let go of it. See StopAskingForSite.
    const std::optional<Waiting> taken = std::exchange(compositor_, {});
  }
}

void OwnScreenQueue::AskForSite(OwnScreenQuestion question, Tell tell) {
  sites_.emplace_back(std::move(question), std::move(tell));
}

void OwnScreenQueue::ReviseForSite(uint32_t id, base::DictValue page) {
  const auto site = std::ranges::find_if(sites_, [id](const Waiting& waiting) {
    return waiting.question.id == id;
  });
  if (site != sites_.end()) {
    site->question.page = std::move(page);
  }
}

void OwnScreenQueue::StopAskingForSite(uint32_t id) {
  const auto site = std::ranges::find_if(sites_, [id](const Waiting& waiting) {
    return waiting.question.id == id;
  });
  if (site == sites_.end()) {
    return;
  }
  // A Tell dropped unanswered can still tell its page, which can ask again. So
  // it is destroyed once the queue has let go of it.
  const Waiting taken = std::move(*site);
  sites_.erase(site);
}

void OwnScreenQueue::SetLocked(bool locked) {
  locked_ = locked;
}

const OwnScreenQuestion* OwnScreenQueue::Next() const {
  if (compositor_) {
    return &compositor_->question;
  }
  return locked_ || sites_.empty() ? nullptr : &sites_.front().question;
}

OwnScreenQueue::Tell OwnScreenQueue::Answered(std::string_view ask,
                                              uint32_t id) {
  if (compositor_ && compositor_->question.ask == ask &&
      compositor_->question.id == id) {
    Tell tell = std::move(compositor_->tell);
    compositor_.reset();
    return tell;
  }
  const auto site =
      std::ranges::find_if(sites_, [ask, id](const Waiting& waiting) {
        return waiting.question.ask == ask && waiting.question.id == id;
      });
  if (site == sites_.end()) {
    return Tell();
  }
  Tell tell = std::move(site->tell);
  sites_.erase(site);
  return tell;
}

}  // namespace domicile
