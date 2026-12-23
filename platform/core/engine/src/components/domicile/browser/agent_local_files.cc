// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/agent_local_files.h"

#include "url/gurl.h"

namespace domicile {

bool LeadsToAnotherFile(const GURL& from, const GURL& to) {
  // The query and the fragment choose no file.
  return to.SchemeIsFile() &&
         !(from.SchemeIsFile() && from.host() == to.host() &&
           from.path() == to.path());
}

}  // namespace domicile
