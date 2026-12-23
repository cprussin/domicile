// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "third_party/blink/public/web/web_domicile_role_name.h"

#include "third_party/blink/public/web/web_ax_object.h"
#include "third_party/blink/renderer/modules/accessibility/ax_object.h"

namespace blink {

WebString DomicileRoleName(const WebAXObject& object) {
  const AXObject* accessible = object;
  return AXObject::RoleName(accessible->ComputeFinalRoleForSerialization());
}

}  // namespace blink
