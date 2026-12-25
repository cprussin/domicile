// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/file_access_asks.h"

#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "base/files/file_path.h"
#include "base/functional/bind.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "url/gurl.h"
#include "url/origin.h"

namespace domicile {
namespace {

using permissions::PermissionAction;
using testing::ElementsAre;

class FileAccessAsksTest : public testing::Test {
 protected:
  void Add(const char* site, const char* path, bool write, std::string name) {
    asks_.Add(url::Origin::Create(GURL(site)), base::FilePath(path), write,
              base::BindOnce(
                  [](std::vector<std::string>* heard, std::string name,
                     PermissionAction action) {
                    heard->push_back(
                        name + (action == PermissionAction::GRANTED ? " yes"
                                                                    : " no"));
                  },
                  &heard_, std::move(name)));
  }

  std::vector<std::string> heard_;
  FileAccessAsks asks_;
};

TEST_F(FileAccessAsksTest, ReadingAndWritingOneFolderIsOneQuestion) {
  // The order `requestPermission()` asks in, then a folder picker's.
  Add("https://a.test", "/home/me/code", /*write=*/false, "read");
  Add("https://a.test", "/home/me/code", /*write=*/true, "write");
  Add("https://a.test", "/home/me/notes", /*write=*/true, "notes write");
  Add("https://a.test", "/home/me/notes", /*write=*/false, "notes read");

  std::optional<FileAccessAsks::Ask> code = asks_.TakeNext();
  ASSERT_TRUE(code.has_value());
  EXPECT_TRUE(code->write);
  std::move(*code).Answer(PermissionAction::GRANTED);
  EXPECT_THAT(heard_, ElementsAre("read yes", "write yes"));

  std::optional<FileAccessAsks::Ask> notes = asks_.TakeNext();
  ASSERT_TRUE(notes.has_value());
  EXPECT_TRUE(notes->write);
  std::move(*notes).Answer(PermissionAction::DENIED);
  EXPECT_THAT(heard_, ElementsAre("read yes", "write yes", "notes write no",
                                  "notes read no"));

  EXPECT_FALSE(asks_.TakeNext().has_value());
}

TEST_F(FileAccessAsksTest, AnotherSitesRequestIsItsOwn) {
  Add("https://a.test", "/home/me/code", /*write=*/false, "a");
  Add("https://b.test", "/home/me/code", /*write=*/true, "b");

  const std::optional<FileAccessAsks::Ask> first = asks_.TakeNext();
  ASSERT_TRUE(first.has_value());
  EXPECT_FALSE(first->write);
  EXPECT_TRUE(asks_.TakeNext().has_value());
}

TEST_F(FileAccessAsksTest, ARequestAfterTheQuestionIsAskedIsANewOne) {
  Add("https://a.test", "/home/me/code", /*write=*/false, "read");
  std::optional<FileAccessAsks::Ask> asked = asks_.TakeNext();
  Add("https://a.test", "/home/me/code", /*write=*/true, "write");

  ASSERT_TRUE(asked.has_value());
  std::move(*asked).Answer(PermissionAction::GRANTED);
  EXPECT_THAT(heard_, ElementsAre("read yes"));
  EXPECT_TRUE(asks_.TakeNext().has_value());
}

}  // namespace
}  // namespace domicile
