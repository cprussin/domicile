// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_NEWEST_SENDER_H_
#define COMPONENTS_DOMICILE_BROWSER_NEWEST_SENDER_H_

#include <optional>
#include <utility>

#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/memory/weak_ptr.h"

namespace domicile {

// Sends a value that keeps changing one at a time: while one is unheard only
// the newest after it waits, so one that changes faster than it is heard never
// queues up.
template <typename T>
class NewestSender {
 public:
  // Sends a value, and runs `heard` once it was.
  using Send = base::RepeatingCallback<void(T value, base::OnceClosure heard)>;

  explicit NewestSender(Send send) : send_(std::move(send)) {}
  NewestSender(const NewestSender&) = delete;
  NewestSender& operator=(const NewestSender&) = delete;
  ~NewestSender() = default;

  void Set(T value) {
    if (sending_) {
      waiting_ = std::move(value);
    } else {
      sending_ = true;
      send_.Run(std::move(value), base::BindOnce(&NewestSender::Heard,
                                                 weak_factory_.GetWeakPtr()));
    }
  }

 private:
  void Heard() {
    sending_ = false;
    if (waiting_.has_value()) {
      T next = std::move(*waiting_);
      waiting_.reset();
      Set(std::move(next));
    }
  }

  const Send send_;
  bool sending_ = false;
  std::optional<T> waiting_;
  base::WeakPtrFactory<NewestSender> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_NEWEST_SENDER_H_
