// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/waiting_bytes.h"

#include <utility>

namespace domicile {

WaitingBytes::WaitingBytes(size_t most) : most_(most) {}

WaitingBytes::~WaitingBytes() = default;

bool WaitingBytes::Push(std::string bytes) {
  if (bytes.size() > most_ - size_) {
    return false;
  }
  size_ += bytes.size();
  waiting_.push_back(std::move(bytes));
  return true;
}

std::string WaitingBytes::Pop() {
  std::string bytes = std::move(waiting_.front());
  waiting_.pop_front();
  size_ -= bytes.size();
  return bytes;
}

}  // namespace domicile
