// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef THIRD_PARTY_BLINK_RENDERER_MODULES_DOMICILE_DOMICILE_LOGGED_TEXT_H_
#define THIRD_PARTY_BLINK_RENDERER_MODULES_DOMICILE_DOMICILE_LOGGED_TEXT_H_

#include "base/containers/span.h"
#include "third_party/blink/renderer/platform/wtf/text/wtf_string.h"
#include "v8/include/v8-forward.h"

namespace blink {

// What a `console` call with `arguments` says in the desktop's log, with each
// object's contents where V8 writes `[object Object]`: `placed {"x":1}`, as
// the SDK's `logger` writes it. Null when no argument is such an object, or
// one can't be read, for V8's own text.
//
// Runs no getter, `toJSON` or proxy trap of the page's, so logging a value
// can't change it. A long value is cut short.
String LoggedText(v8::Isolate* isolate,
                  v8::Local<v8::Context> context,
                  base::span<const v8::Local<v8::Value>> arguments);

}  // namespace blink

#endif  // THIRD_PARTY_BLINK_RENDERER_MODULES_DOMICILE_DOMICILE_LOGGED_TEXT_H_
