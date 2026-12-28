// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_QUEUE_H_
#define COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_QUEUE_H_

#include <stdint.h>

#include <deque>
#include <optional>
#include <string_view>

#include "base/functional/callback.h"
#include "base/values.h"
#include "components/domicile/browser/own_screen_answer.h"

namespace domicile {

// Which question Domicile's own screen shows.
//
// The compositor's comes first: it asks one at a time, and only while the desk
// is unlocked. A website's waits for it, for the ones before it, and for the
// desk to unlock. One taken down to wait is asked again from the start.
class OwnScreenQueue {
 public:
  // Gets the line that answers a question. See `OwnScreenQuestion::Read`.
  using Tell = base::OnceCallback<void(base::DictValue)>;

  explicit OwnScreenQueue(bool locked);

  OwnScreenQueue(const OwnScreenQueue&) = delete;
  OwnScreenQueue& operator=(const OwnScreenQueue&) = delete;

  ~OwnScreenQueue();

  // Replaces the compositor's last question, which it gave up on.
  void AskForCompositor(OwnScreenQuestion question, Tell tell);
  // Drops the compositor's question if it is an `ask`.
  void TakeBack(std::string_view ask);

  void AskForSite(OwnScreenQuestion question, Tell tell);
  // Changes what the page reads for the website's question `id`, if it still
  // waits.
  void ReviseForSite(uint32_t id, base::DictValue page);
  // Drops the website's question `id`, if it still waits.
  void StopAskingForSite(uint32_t id);

  void SetLocked(bool locked);

  // The question to show, or null. Valid until the queue changes.
  const OwnScreenQuestion* Next() const;

  // Drops the question `ask` and `id` name, which was answered. Returns who to
  // tell, or a null callback when it was taken back meanwhile.
  Tell Answered(std::string_view ask, uint32_t id);

 private:
  struct Waiting {
    OwnScreenQuestion question;
    Tell tell;
  };

  std::optional<Waiting> compositor_;
  std::deque<Waiting> sites_;
  bool locked_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_QUEUE_H_
