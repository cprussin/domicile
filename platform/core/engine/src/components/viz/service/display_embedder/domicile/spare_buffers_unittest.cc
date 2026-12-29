// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/viz/service/display_embedder/domicile/spare_buffers.h"

#include <optional>

#include "base/time/time.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace viz::domicile {
namespace {

const base::TimeTicks kStart = base::TimeTicks() + base::Seconds(100);

TEST(SpareBuffersTest, FramesCloseTogetherKeepEveryBufferForTenSeconds) {
  SpareBuffers buffers(/*at_rest=*/1);
  buffers.OnFrame(kStart);
  const base::TimeTicks second = kStart + base::Milliseconds(16);
  buffers.OnFrame(second);

  EXPECT_EQ(buffers.Wanted(3, second), 3u);
  EXPECT_EQ(buffers.UntilFewer(second), base::Seconds(10));
  EXPECT_EQ(buffers.Wanted(3, second + base::Milliseconds(9999)), 3u);
  EXPECT_EQ(buffers.Wanted(3, second + base::Seconds(10)), 1u);
}

TEST(SpareBuffersTest, AFrameEachSecondKeepsTheOneShownAndTheNext) {
  SpareBuffers buffers(/*at_rest=*/1);
  for (int second = 0; second < 30; ++second) {
    const base::TimeTicks now = kStart + base::Seconds(second);
    buffers.OnFrame(now);
    EXPECT_EQ(buffers.Wanted(3, now), 2u);
    EXPECT_EQ(buffers.UntilFewer(now), base::Seconds(10));
  }
}

TEST(SpareBuffersTest, AStillScreenKeepsWhatItIsToldTo) {
  SpareBuffers one(/*at_rest=*/1);
  SpareBuffers two(/*at_rest=*/2);
  one.OnFrame(kStart);
  two.OnFrame(kStart);

  const base::TimeTicks later = kStart + base::Seconds(10);
  EXPECT_EQ(one.Wanted(3, later), 1u);
  EXPECT_EQ(two.Wanted(3, later), 2u);
  EXPECT_EQ(one.UntilFewer(later), std::nullopt);
}

TEST(SpareBuffersTest, NeverWantsMoreThanThereAre) {
  SpareBuffers buffers(/*at_rest=*/3);
  buffers.OnFrame(kStart);

  EXPECT_EQ(buffers.Wanted(2, kStart), 2u);
}

}  // namespace
}  // namespace viz::domicile
