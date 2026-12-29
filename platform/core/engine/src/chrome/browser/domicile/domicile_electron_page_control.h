// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_ELECTRON_PAGE_CONTROL_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_ELECTRON_PAGE_CONTROL_H_

#include <optional>

#include "base/functional/callback_forward.h"
#include "base/values.h"
#include "components/domicile/browser/electron_app.h"
#include "components/domicile/browser/electron_page_call.h"

namespace domicile {

class ElectronPage;

// Carries out an app's page call, `method`, on `page`, and runs `done` once
// with what it gave or why it gave nothing. See electron_page_call.h.
void CallElectronPage(ElectronPage& page,
                      ElectronPageMethod method,
                      ElectronPageAnswer done);

// `done` for a renderer's answer of what a script gave, as electron_frame.mojom
// says it: nothing when its document went first, too.
base::OnceCallback<void(std::optional<base::ListValue>)> ScriptAnswer(
    ElectronPageAnswer done);

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_ELECTRON_PAGE_CONTROL_H_
