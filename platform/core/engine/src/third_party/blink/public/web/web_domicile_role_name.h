// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef THIRD_PARTY_BLINK_PUBLIC_WEB_WEB_DOMICILE_ROLE_NAME_H_
#define THIRD_PARTY_BLINK_PUBLIC_WEB_WEB_DOMICILE_ROLE_NAME_H_

#include "third_party/blink/public/platform/web_common.h"
#include "third_party/blink/public/platform/web_string.h"

namespace blink {

class WebAXObject;

// Domicile's engine fork. `object`'s role as DevTools' Accessibility domain
// names it, which is how an agent's snapshot of the page does too: the ARIA
// role, or the engine's own name for one ARIA has none for. `object` is not
// detached.
BLINK_EXPORT WebString DomicileRoleName(const WebAXObject& object);

}  // namespace blink

#endif  // THIRD_PARTY_BLINK_PUBLIC_WEB_WEB_DOMICILE_ROLE_NAME_H_
