// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_DRAGGED_FILES_H_
#define COMPONENTS_DOMICILE_BROWSER_DRAGGED_FILES_H_

#include <optional>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

#include "base/unguessable_token.h"
#include "ui/base/clipboard/file_info.h"
#include "url/origin.h"

namespace domicile {

using DragCustomData = std::unordered_map<std::u16string, std::u16string>;

// The type an app names the files it drags under: `{"paths": ["/a/b"]}`.
inline constexpr char16_t kDraggedFilesType[] = u"application/x-domicile-files";

// The files `json` names, or none if any of them is not a plain absolute path.
std::vector<ui::FileInfo> FilesNamedIn(std::u16string_view json);

// Keeps the files `app` drags until the next such drag. The browser drops
// every path a page puts in a drag, because the target page may read what is
// dropped on it. An app module may read them all already.
//
// THIS IS NOT THE ACCESS CONTROL. The caller checks that an app's own document
// started the drag, as WebViewGuest::DidStartDrag does. UI thread only, as is
// the rest.
void CarryDraggedFiles(const base::UnguessableToken& drag_id,
                       const url::Origin& app,
                       const DragCustomData& custom_data);

// Whether a page of `target` is dragged files by its own app, and so may read
// kDraggedFilesType. From any other page the type is a claim: an app that
// believed it would move whatever files the page named.
bool IsAppsOwnDrag(const std::optional<base::UnguessableToken>& drag_id,
                   const url::Origin& target);

// Whether a page of `target` may be told where files dropped on it are: an app
// module's, which may read every file already. A site gets each file and not
// its place.
bool MayKnowPaths(const url::Origin& target);

// `files` as kDraggedFilesType names them, to be copied. Leaves out a path that
// is not UTF-8, which JSON can't name.
std::u16string NamesOf(const std::vector<ui::FileInfo>& files);

// The files `drag_id` carries, or none if it is not an app's drag.
std::vector<ui::FileInfo> DraggedFiles(
    const std::optional<base::UnguessableToken>& drag_id);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_DRAGGED_FILES_H_
