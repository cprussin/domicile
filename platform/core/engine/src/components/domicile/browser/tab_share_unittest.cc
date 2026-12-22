// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/tab_share.h"

#include <memory>
#include <utility>

#include "base/functional/bind.h"
#include "base/functional/callback_helpers.h"
#include "base/test/bind.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

// Whether a TabShare reports a capture now, and what ends that capture.
struct Listed {
  bool shared = false;
  base::RepeatingClosure stop;
};

std::unique_ptr<TabShare> ShareInto(Listed& listed) {
  return std::make_unique<TabShare>(
      base::BindLambdaForTesting([&listed](base::RepeatingClosure stop) {
        listed.shared = true;
        listed.stop = std::move(stop);
        return base::ScopedClosureRunner(
            base::BindLambdaForTesting([&listed] { listed.shared = false; }));
      }));
}

void Start(TabShare& share, base::RepeatingClosure stop) {
  share.OnStarted(std::move(stop), {}, "label", {}, {});
}

TEST(TabShareTest, AWindowIsSharedFromTheCapturesStartToItsEnd) {
  Listed listed;
  std::unique_ptr<TabShare> share = ShareInto(listed);
  EXPECT_FALSE(listed.shared);

  Start(*share, base::DoNothing());
  EXPECT_TRUE(listed.shared);

  share.reset();
  EXPECT_FALSE(listed.shared);
}

TEST(TabShareTest, StoppingTheShareEndsTheCapture) {
  Listed listed;
  bool stopped = false;
  std::unique_ptr<TabShare> share = ShareInto(listed);
  Start(*share, base::BindLambdaForTesting([&stopped] { stopped = true; }));

  listed.stop.Run();
  EXPECT_TRUE(stopped);
}

}  // namespace
}  // namespace domicile
