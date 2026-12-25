// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/own_screen_folders.h"

#include <stddef.h>
#include <sys/stat.h>
#include <sys/types.h>

#include <string>
#include <string_view>
#include <utility>

#include "base/files/file.h"
#include "base/files/file_enumerator.h"
#include "base/files/file_path.h"
#include "base/files/file_util.h"
#include "base/strings/string_util.h"

namespace domicile {
namespace {

constexpr char kKind[] = "kind";
constexpr char kPath[] = "path";

// Far more than `xdg-user-dirs` writes.
constexpr size_t kUserDirsLimit = 64 * 1024;

// As `mkdir` does.
constexpr mode_t kFolderMode = 0777;

base::DictValue Failed(base::File::Error error) {
  std::string_view name = "other";
  switch (error) {
    case base::File::FILE_ERROR_EXISTS:
      name = "already_exists";
      break;
    case base::File::FILE_ERROR_ACCESS_DENIED:
      name = "permission_denied";
      break;
    case base::File::FILE_ERROR_NOT_FOUND:
      name = "not_found";
      break;
    default:
      break;
  }
  return base::DictValue()
      .Set(kKind, "failed")
      .Set("error", name)
      .Set("message", base::File::ErrorToString(error));
}

base::DictValue FailedWithErrno() {
  return Failed(base::File::GetLastFileError());
}

base::DictValue List(const base::FilePath& folder) {
  base::ListValue names;
  // Names alone, as an entry whose type it can't read would be left out.
  base::FileEnumerator entries(
      folder, /*recursive=*/false, base::FileEnumerator::NAMES_ONLY,
      /*pattern=*/"*", base::FileEnumerator::FolderSearchPolicy::MATCH_ONLY,
      base::FileEnumerator::ErrorPolicy::STOP_ENUMERATION);
  for (base::FilePath entry = entries.Next(); !entry.empty();
       entry = entries.Next()) {
    std::string name = entry.BaseName().value();
    if (base::IsStringUTF8(name)) {
      // Follows links, so a link to a folder is one.
      names.Append(base::DirectoryExists(entry) ? name + "/" : name);
    }
  }
  if (entries.GetError() != base::File::FILE_OK) {
    return Failed(entries.GetError());
  }
  return base::DictValue().Set(kKind, "listed").Set("names", std::move(names));
}

base::DictValue Create(const base::FilePath& folder) {
  // Not base::CreateDirectory, which is content with one already there.
  if (mkdir(folder.value().c_str(), kFolderMode) != 0) {
    return FailedWithErrno();
  }
  return base::DictValue().Set(kKind, "created");
}

base::DictValue Find(const base::FilePath& folder) {
  const base::FilePath real = base::MakeAbsoluteFilePath(folder);
  if (real.empty() || !base::DirectoryExists(real)) {
    return Failed(base::File::FILE_ERROR_NOT_FOUND);
  }
  return base::DictValue().Set(kKind, "found").Set(kPath, real.value());
}

base::DictValue UserDirs(const base::FilePath& home) {
  std::string text;
  if (!base::ReadFileToStringWithMaxSize(
          home.Append(".config").Append("user-dirs.dirs"), &text,
          kUserDirsLimit)) {
    return Failed(base::File::FILE_ERROR_NOT_FOUND);
  }
  return base::DictValue().Set(kKind, "read").Set("text", text);
}

}  // namespace

base::DictValue AnswerFolders(const base::DictValue& ask) {
  const std::string* kind = ask.FindString(kKind);
  const std::string* named = ask.FindString(kPath);
  const base::FilePath path(named == nullptr ? std::string() : *named);
  if (kind == nullptr || !path.IsAbsolute()) {
    return Failed(base::File::FILE_ERROR_INVALID_OPERATION);
  }
  if (*kind == "list") {
    return List(path);
  }
  if (*kind == "create") {
    return Create(path);
  }
  if (*kind == "find") {
    return Find(path);
  }
  if (*kind == "userDirs") {
    return UserDirs(path);
  }
  return Failed(base::File::FILE_ERROR_INVALID_OPERATION);
}

}  // namespace domicile
