// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include <cstdint>
#include <limits>

#include "testing/gtest/include/gtest/gtest.h"
#include "ui/gfx/linux/gbm_util.h"

namespace ui {
namespace {

// A client says where its buffer's first plane starts, and the GPU reads from
// there. Here rather than beside gbm_util, whose tests no job here builds.
TEST(GbmPlaneTest, APlaneMayStartPartwayIntoItsMemory) {
  EXPECT_TRUE(PlaneEndsInMemory(/*offset=*/4096, /*stride=*/256,
                                /*height=*/16, /*size=*/8192));
  EXPECT_TRUE(PlaneEndsInMemory(0, 256, 16, 4096));
}

TEST(GbmPlaneTest, APlaneThatEndsPastItsMemoryIsRefused) {
  EXPECT_FALSE(PlaneEndsInMemory(4097, 256, 16, 8192));
  EXPECT_FALSE(PlaneEndsInMemory(4096, 256, 17, 8192));
  EXPECT_FALSE(PlaneEndsInMemory(16384, 256, 16, 8192));
}

// Its end would wrap around to an address inside its memory.
TEST(GbmPlaneTest, AnOffsetThatOverflowsIsRefused) {
  EXPECT_FALSE(PlaneEndsInMemory(std::numeric_limits<uint64_t>::max() - 100,
                                 256, 16, 8192));
}

}  // namespace
}  // namespace ui
