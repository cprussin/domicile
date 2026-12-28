// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/spelling_dictionary.h"

#include <stdint.h>

#include <array>
#include <string>

#include "base/files/file_path.h"
#include "base/files/file_util.h"
#include "base/files/scoped_temp_dir.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

constexpr char kWords[] = "BDic, and the words";

// kWords, as `zstd -19` packs a file: its size, the words and a checksum.
constexpr std::array<uint8_t, 32> kPackedWords = {
    0x28, 0xb5, 0x2f, 0xfd, 0x24, 0x13, 0x99, 0x00, 0x00, 0x42, 0x44,
    0x69, 0x63, 0x2c, 0x20, 0x61, 0x6e, 0x64, 0x20, 0x74, 0x68, 0x65,
    0x20, 0x77, 0x6f, 0x72, 0x64, 0x73, 0x68, 0x74, 0x41, 0x67};

class SpellingDictionaryTest : public testing::Test {
 protected:
  void SetUp() override { ASSERT_TRUE(dir_.CreateUniqueTempDir()); }

  base::FilePath packed() const {
    return dir_.GetPath().AppendASCII("en-US-10-2.bdic.zst");
  }

  base::FilePath dictionary() const {
    return dir_.GetPath().AppendASCII("en-US-10-2.bdic");
  }

  std::string Words() const {
    std::string words;
    EXPECT_TRUE(base::ReadFileToString(dictionary(), &words));
    return words;
  }

  base::ScopedTempDir dir_;
};

TEST_F(SpellingDictionaryTest, UnpacksADictionary) {
  ASSERT_TRUE(base::WriteFile(packed(), kPackedWords));

  EXPECT_TRUE(UnpackSpellingDictionary(packed(), dictionary()));

  EXPECT_EQ(Words(), kWords);
}

TEST_F(SpellingDictionaryTest, ReplacesTheOneThere) {
  ASSERT_TRUE(base::WriteFile(packed(), kPackedWords));
  ASSERT_TRUE(base::WriteFile(dictionary(), "a longer one, cut short halfway"));

  EXPECT_TRUE(UnpackSpellingDictionary(packed(), dictionary()));

  EXPECT_EQ(Words(), kWords);
}

TEST_F(SpellingDictionaryTest, RefusesAMissingOne) {
  EXPECT_FALSE(UnpackSpellingDictionary(packed(), dictionary()));

  EXPECT_FALSE(base::PathExists(dictionary()));
}

TEST_F(SpellingDictionaryTest, RefusesADamagedOne) {
  std::array<uint8_t, 32> damaged = kPackedWords;
  damaged[12] = 'k';
  ASSERT_TRUE(base::WriteFile(packed(), damaged));
  ASSERT_TRUE(base::WriteFile(dictionary(), "the last one"));

  EXPECT_FALSE(UnpackSpellingDictionary(packed(), dictionary()));

  EXPECT_EQ(Words(), "the last one");
}

TEST_F(SpellingDictionaryTest, RefusesWhatIsNotADictionary) {
  ASSERT_TRUE(base::WriteFile(packed(), "not a zstd frame"));

  EXPECT_FALSE(UnpackSpellingDictionary(packed(), dictionary()));

  EXPECT_FALSE(base::PathExists(dictionary()));
}

}  // namespace
}  // namespace domicile
