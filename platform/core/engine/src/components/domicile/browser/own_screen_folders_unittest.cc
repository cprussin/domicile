// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/own_screen_folders.h"

#include <string>
#include <string_view>
#include <vector>

#include "base/files/file_path.h"
#include "base/files/file_util.h"
#include "base/files/scoped_temp_dir.h"
#include "base/values.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

class OwnScreenFoldersTest : public testing::Test {
 protected:
  void SetUp() override { ASSERT_TRUE(home_.CreateUniqueTempDir()); }

  base::FilePath At(std::string_view name) const {
    return home_.GetPath().Append(name);
  }
  base::DictValue Ask(std::string_view kind, const base::FilePath& path) const {
    return AnswerFolders(
        base::DictValue().Set("kind", kind).Set("path", path.value()));
  }
  // The kind of a reply, or the error when it failed.
  static std::string Went(const base::DictValue& reply) {
    const std::string* error = reply.FindString("error");
    return error == nullptr ? *reply.FindString("kind") : *error;
  }

  base::ScopedTempDir home_;
};

TEST_F(OwnScreenFoldersTest, ListsAFolderAndSaysWhatIsOne) {
  ASSERT_TRUE(base::CreateDirectory(At("Pictures")));
  ASSERT_TRUE(base::WriteFile(At("notes.txt"), "hello"));
  ASSERT_TRUE(base::WriteFile(At(".hidden"), ""));
  ASSERT_TRUE(base::CreateSymbolicLink(At("Pictures"), At("Photos")));
  ASSERT_TRUE(base::CreateSymbolicLink(At("gone"), At("dangling")));

  const base::DictValue reply = Ask("list", home_.GetPath());
  EXPECT_EQ(Went(reply), "listed");
  std::vector<std::string> names;
  for (const base::Value& name : *reply.FindList("names")) {
    names.push_back(name.GetString());
  }
  EXPECT_THAT(names, testing::UnorderedElementsAre("Pictures/", "Photos/",
                                                   "notes.txt", ".hidden",
                                                   "dangling"));
}

TEST_F(OwnScreenFoldersTest, SaysWhyItCannotList) {
  EXPECT_EQ(Went(Ask("list", At("nowhere"))), "not_found");
}

TEST_F(OwnScreenFoldersTest, MakesAFolderButNeverOverSomething) {
  EXPECT_EQ(Went(Ask("create", At("New"))), "created");
  EXPECT_TRUE(base::DirectoryExists(At("New")));
  EXPECT_EQ(Went(Ask("create", At("New"))), "already_exists");
  EXPECT_EQ(Went(Ask("create", At("nowhere/New"))), "not_found");
}

TEST_F(OwnScreenFoldersTest, FindsAFolderThroughItsLinks) {
  ASSERT_TRUE(base::CreateDirectory(At("Pictures")));
  ASSERT_TRUE(base::WriteFile(At("notes.txt"), "hello"));
  ASSERT_TRUE(base::CreateSymbolicLink(At("Pictures"), At("Photos")));

  EXPECT_EQ(*Ask("find", At("Photos")).FindString("path"),
            base::MakeAbsoluteFilePath(At("Pictures")).value());
  EXPECT_EQ(Went(Ask("find", At("notes.txt"))), "not_found");
  EXPECT_EQ(Went(Ask("find", At("nowhere"))), "not_found");
}

TEST_F(OwnScreenFoldersTest, ReadsWhatTheUsersFoldersAreCalled) {
  EXPECT_EQ(Went(Ask("userDirs", home_.GetPath())), "not_found");
  ASSERT_TRUE(base::CreateDirectory(At(".config")));
  ASSERT_TRUE(base::WriteFile(At(".config/user-dirs.dirs"), "dirs"));
  EXPECT_EQ(*Ask("userDirs", home_.GetPath()).FindString("text"), "dirs");
}

TEST_F(OwnScreenFoldersTest, RefusesAnythingElse) {
  EXPECT_EQ(Went(Ask("read", At("notes.txt"))), "other");
  EXPECT_EQ(Went(Ask("list", base::FilePath("Pictures"))), "other");
  EXPECT_EQ(Went(AnswerFolders(base::DictValue())), "other");
}

}  // namespace
}  // namespace domicile
