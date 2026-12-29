// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/dragged_files.h"

#include <optional>
#include <utility>

#include "base/files/file_path.h"
#include "base/json/json_reader.h"
#include "base/json/json_writer.h"
#include "base/no_destructor.h"
#include "base/strings/string_util.h"
#include "base/strings/utf_string_conversions.h"
#include "base/values.h"
#include "components/domicile/common/domicile_scheme.h"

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

bool MayKnowPaths(const url::Origin& target) {
  return target.scheme() == kDomicileScheme &&
         target.host().starts_with(kDomicileAppHostPrefix);
}

std::u16string NamesOf(const std::vector<ui::FileInfo>& files) {
  base::ListValue paths;
  for (const ui::FileInfo& file : files) {
    if (base::IsStringUTF8(file.path.value())) {
      paths.Append(file.path.value());
    }
  }
  return base::UTF8ToUTF16(
      base::WriteJson(
          base::DictValue().Set("cut", false).Set("paths", std::move(paths)))
          .value());
}

std::vector<ui::FileInfo> DraggedFiles(
    const std::optional<base::UnguessableToken>& drag_id) {
  const std::optional<Carried>& carried = Slot();
  return carried && carried->drag_id == drag_id ? carried->files
                                                : std::vector<ui::FileInfo>();
}

}  // namespace domicile
