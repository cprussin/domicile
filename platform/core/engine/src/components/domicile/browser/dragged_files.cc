// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/dragged_files.h"

#include <optional>
#include <utility>

#include "base/files/file_path.h"
#include "base/json/json_reader.h"
#include "base/no_destructor.h"
#include "base/strings/utf_string_conversions.h"
#include "base/values.h"

namespace domicile {
namespace {

struct Carried {
  base::UnguessableToken drag_id;
  url::Origin app;
  std::vector<ui::FileInfo> files;
};

std::optional<Carried>& Slot() {
  static base::NoDestructor<std::optional<Carried>> carried;
  return *carried;
}

}  // namespace

std::vector<ui::FileInfo> FilesNamedIn(std::u16string_view json) {
  const std::optional<base::DictValue> named =
      base::JSONReader::ReadDict(base::UTF16ToUTF8(json), base::JSON_PARSE_RFC);
  const base::ListValue* paths = named ? named->FindList("paths") : nullptr;
  if (!paths) {
    return {};
  }
  std::vector<ui::FileInfo> files;
  for (const base::Value& value : *paths) {
    if (!value.is_string()) {
      return {};
    }
    const base::FilePath path =
        base::FilePath::FromUTF8Unsafe(value.GetString());
    if (!path.IsAbsolute() || path.ReferencesParent()) {
      return {};
    }
    files.emplace_back(path, path.BaseName());
  }
  return files;
}

void CarryDraggedFiles(const base::UnguessableToken& drag_id,
                       const url::Origin& app,
                       const DragCustomData& custom_data) {
  const auto named = custom_data.find(kDraggedFilesType);
  if (named != custom_data.end()) {
    Slot() = Carried{drag_id, app, FilesNamedIn(named->second)};
  }
}

bool IsAppsOwnDrag(const std::optional<base::UnguessableToken>& drag_id,
                   const url::Origin& target) {
  const std::optional<Carried>& carried = Slot();
  return carried && carried->drag_id == drag_id && carried->app == target;
}

std::vector<ui::FileInfo> DraggedFiles(
    const std::optional<base::UnguessableToken>& drag_id) {
  const std::optional<Carried>& carried = Slot();
  return carried && carried->drag_id == drag_id ? carried->files
                                                : std::vector<ui::FileInfo>();
}

}  // namespace domicile
