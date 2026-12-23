// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_HISTORY_IMPORT_H_
#define COMPONENTS_DOMICILE_BROWSER_HISTORY_IMPORT_H_

#include <vector>

#include "components/domicile/browser/command_protocol.h"

namespace base {
class CancelableTaskTracker;
}

namespace history {
class HistoryService;
}

namespace domicile {

// Adds to `service` each of `visits` it does not have and would still keep,
// marked as imported. Runs `imported` once, after returning, with how many it
// added.
void AddImportedVisits(history::HistoryService& service,
                       std::vector<ImportedVisit> visits,
                       VisitsImported imported,
                       base::CancelableTaskTracker& tracker);

// Deletes from `service` every visit `AddImportedVisits` added, as their user
// would. Runs `done` once, after returning.
void DeleteImportedVisits(history::HistoryService& service,
                          CommandDone done,
                          base::CancelableTaskTracker& tracker);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_HISTORY_IMPORT_H_
