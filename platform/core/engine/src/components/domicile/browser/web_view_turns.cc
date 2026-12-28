// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/web_view_turns.h"

#include <algorithm>
#include <utility>

#include "base/functional/bind.h"
#include "base/functional/callback_helpers.h"
#include "base/location.h"
#include "base/task/sequenced_task_runner.h"

namespace domicile {

WebViewTurns::WebViewTurns() = default;
WebViewTurns::~WebViewTurns() = default;

int WebViewTurns::Join() {
  return ++last_asker_;
}

void WebViewTurns::Ask(WebViewQuestion question, int asker, Show show) {
  Line& line = lines_[question];
  const bool takes_place = question == WebViewQuestion::kPicker ||
                           (line.up.has_value() && line.up->asker == asker);
  if (takes_place || (!line.up.has_value() && line.waiting.empty())) {
    Start(question, asker, std::move(show));
    return;
  }
  const auto last = std::ranges::find(line.waiting, asker, &Waiting::asker);
  if (last != line.waiting.end()) {
    // Dropped last: its answer may ask or withdraw here.
    std::swap(last->show, show);
  } else {
    line.waiting.push_back({.asker = asker, .show = std::move(show)});
  }
}

bool WebViewTurns::Withdraw(WebViewQuestion question, int asker) {
  if (IsUp(question, asker)) {
    lines_[question].up.reset();
    NextSoon(question);
    return true;
  }
  auto& waiting = lines_[question].waiting;
  const auto found = std::ranges::find(waiting, asker, &Waiting::asker);
  if (found != waiting.end()) {
    // Dropped last, as in Ask.
    const Show dropped = std::move(found->show);
    waiting.erase(found);
  }
  return false;
}

bool WebViewTurns::IsUp(WebViewQuestion question, int asker) const {
  const auto line = lines_.find(question);
  return line != lines_.end() && line->second.up.has_value() &&
         line->second.up->asker == asker;
}

void WebViewTurns::Start(WebViewQuestion question, int asker, Show show) {
  const int showing = ++last_showing_;
  lines_[question].up = Up{.asker = asker, .showing = showing};
  // Run or dropped, it says so.
  std::move(show).Run(base::BindOnce(
      [](base::ScopedClosureRunner answered) {},
      base::ScopedClosureRunner(base::BindOnce(&WebViewTurns::Answered,
                                               weak_factory_.GetWeakPtr(),
                                               question, showing))));
}

void WebViewTurns::Answered(WebViewQuestion question, int showing) {
  Line& line = lines_[question];
  if (line.up.has_value() && line.up->showing == showing) {
    line.up.reset();
    NextSoon(question);
  }
}

void WebViewTurns::NextSoon(WebViewQuestion question) {
  base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
      FROM_HERE, base::BindOnce(&WebViewTurns::Next, weak_factory_.GetWeakPtr(),
                                question));
}

void WebViewTurns::Next(WebViewQuestion question) {
  Line& line = lines_[question];
  if (!line.up.has_value() && !line.waiting.empty()) {
    Waiting next = std::move(line.waiting.front());
    line.waiting.pop_front();
    Start(question, next.asker, std::move(next.show));
  }
}

}  // namespace domicile
