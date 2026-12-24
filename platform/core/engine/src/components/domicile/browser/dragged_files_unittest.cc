// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/dragged_files.h"

#include <optional>
#include <string>
#include <vector>

#include "base/files/file_path.h"
#include "base/unguessable_token.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "url/gurl.h"
#include "url/origin.h"

namespace domicile {
namespace {

url::Origin App() {
  return url::Origin::Create(GURL("https://files.example/"));
}

url::Origin Site() {
  return url::Origin::Create(GURL("https://site.example/"));
}

std::vector<std::string> Paths(const std::vector<ui::FileInfo>& files) {
  std::vector<std::string> paths;
  for (const ui::FileInfo& file : files) {
    paths.push_back(file.path.AsUTF8Unsafe());
  }
  return paths;
}

DragCustomData Naming(const std::u16string& json) {
  return {{kDraggedFilesType, json}};
}

TEST(DraggedFilesTest, FilesAreTheAbsolutePathsNamed) {
  const std::vector<ui::FileInfo> files = FilesNamedIn(
      u"{\"cut\":false,\"paths\":[\"/a/caf\u00e9 1.txt\",\"/b\"]}");

  EXPECT_EQ(Paths(files),
            (std::vector<std::string>{"/a/caf\xc3\xa9 1.txt", "/b"}));
  EXPECT_EQ(files[0].display_name.AsUTF8Unsafe(), "caf\xc3\xa9 1.txt");
}

TEST(DraggedFilesTest, AnythingElseNamesNoFiles) {
  EXPECT_TRUE(FilesNamedIn(u"").empty());
  EXPECT_TRUE(FilesNamedIn(u"[\"/a\"]").empty());
  EXPECT_TRUE(FilesNamedIn(u"{\"paths\":\"/a\"}").empty());
  EXPECT_TRUE(FilesNamedIn(u"{\"paths\":[\"/a\",1]}").empty());
  EXPECT_TRUE(FilesNamedIn(u"{\"paths\":[\"a\"]}").empty());
  EXPECT_TRUE(FilesNamedIn(u"{\"paths\":[\"/a/../b\"]}").empty());
}

TEST(DraggedFilesTest, AnAppsDragCarriesTheFilesItNamed) {
  const base::UnguessableToken drag = base::UnguessableToken::Create();
  CarryDraggedFiles(drag, App(), Naming(u"{\"paths\":[\"/a\"]}"));

  EXPECT_EQ(Paths(DraggedFiles(drag)), std::vector<std::string>{"/a"});
  // Every page it enters is given them.
  EXPECT_EQ(Paths(DraggedFiles(drag)), std::vector<std::string>{"/a"});
}

TEST(DraggedFilesTest, AnotherDragCarriesNone) {
  CarryDraggedFiles(base::UnguessableToken::Create(), App(),
                    Naming(u"{\"paths\":[\"/a\"]}"));

  EXPECT_TRUE(DraggedFiles(base::UnguessableToken::Create()).empty());
  // From another program.
  EXPECT_TRUE(DraggedFiles(std::nullopt).empty());
}

TEST(DraggedFilesTest, OnlyTheAppItselfReadsWhatItNamed) {
  const base::UnguessableToken drag = base::UnguessableToken::Create();
  CarryDraggedFiles(drag, App(), Naming(u"{\"paths\":[\"/a\"]}"));

  EXPECT_TRUE(IsAppsOwnDrag(drag, App()));
  EXPECT_FALSE(IsAppsOwnDrag(drag, Site()));
  EXPECT_FALSE(IsAppsOwnDrag(base::UnguessableToken::Create(), App()));
  EXPECT_FALSE(IsAppsOwnDrag(std::nullopt, App()));
}

TEST(DraggedFilesTest, ADragThatNamesNoneCarriesNone) {
  const base::UnguessableToken drag = base::UnguessableToken::Create();
  CarryDraggedFiles(drag, App(), {{u"text/x-other", u"/a"}});

  EXPECT_TRUE(DraggedFiles(drag).empty());
}

}  // namespace
}  // namespace domicile
