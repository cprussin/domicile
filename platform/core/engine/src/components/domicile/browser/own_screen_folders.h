// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_FOLDERS_H_
#define COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_FOLDERS_H_

#include "base/values.h"

namespace domicile {

// Does what the file dialog on Domicile's own screen asks of the user's
// folders, `{"kind": …, "path": …}` with an absolute path, and says how it
// went. No kind reads a file the user picks.
//
// - `list`: `{"kind": "listed", "names": […]}`, folders, and links to them,
//   ending in `/`. A name that is not UTF-8 is left out.
// - `create`: makes a folder, `{"kind": "created"}`.
// - `find`: `{"kind": "found", "path": …}`, the folder with every link
//   resolved.
// - `userDirs`: `{"kind": "read", "text": …}`, the names of the user's own
//   folders (`.config/user-dirs.dirs` in the home `path`).
//
// Otherwise `{"kind": "failed", "error": …, "message": …}`, where `error` is
// `already_exists`, `permission_denied`, `not_found` or `other`.
//
// Blocks, so it belongs on a thread that may.
base::DictValue AnswerFolders(const base::DictValue& ask);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_FOLDERS_H_
