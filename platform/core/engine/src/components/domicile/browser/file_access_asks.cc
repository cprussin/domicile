// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/file_access_asks.h"

#include <algorithm>
#include <utility>

namespace domicile {

FileAccessAsks::Ask::Ask(url::Origin origin,
                         base::FilePath path,
                         bool write,
                         Answered answered)
    : origin(std::move(origin)), path(std::move(path)), write(write) {
  this->answered.push_back(std::move(answered));
}
FileAccessAsks::Ask::Ask(Ask&&) = default;
FileAccessAsks::Ask& FileAccessAsks::Ask::operator=(Ask&&) = default;
FileAccessAsks::Ask::~Ask() = default;

void FileAccessAsks::Ask::Answer(permissions::PermissionAction action) && {
  for (Answered& answer : std::exchange(answered, {})) {
    std::move(answer).Run(action);
  }
}

FileAccessAsks::FileAccessAsks() = default;
FileAccessAsks::~FileAccessAsks() = default;

void FileAccessAsks::Add(const url::Origin& origin,
                         const base::FilePath& path,
                         bool write,
                         Answered answered) {
  auto same = std::ranges::find_if(waiting_, [&](const Ask& ask) {
    return ask.origin == origin && ask.path == path;
  });
  if (same == waiting_.end()) {
    waiting_.emplace_back(origin, path, write, std::move(answered));
    return;
  }
  same->write = same->write || write;
  same->answered.push_back(std::move(answered));
}

std::optional<FileAccessAsks::Ask> FileAccessAsks::TakeNext() {
  if (waiting_.empty()) {
    return std::nullopt;
  }
  std::optional<Ask> next = std::move(waiting_.front());
  waiting_.pop_front();
  return next;
}

}  // namespace domicile
