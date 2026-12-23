// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_WAITING_BYTES_H_
#define COMPONENTS_DOMICILE_BROWSER_WAITING_BYTES_H_

#include <cstddef>
#include <string>

#include "base/containers/circular_deque.h"

namespace domicile {

// Strings waiting, in order, for a reader that may be slower than their
// writer or never read again, up to a limit on their bytes.
class WaitingBytes {
 public:
  explicit WaitingBytes(size_t most);
  WaitingBytes(const WaitingBytes&) = delete;
  WaitingBytes& operator=(const WaitingBytes&) = delete;
  ~WaitingBytes();

  // False, and `bytes` is dropped, when it would pass the limit.
  [[nodiscard]] bool Push(std::string bytes);
  // The string that has waited longest. There must be one.
  std::string Pop();

  bool empty() const { return waiting_.empty(); }

 private:
  const size_t most_;
  // The bytes in `waiting_`.
  size_t size_ = 0;
  base::circular_deque<std::string> waiting_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_WAITING_BYTES_H_
