// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef THIRD_PARTY_BLINK_RENDERER_MODULES_DOMICILE_DOMICILE_CONSOLE_H_
#define THIRD_PARTY_BLINK_RENDERER_MODULES_DOMICILE_DOMICILE_CONSOLE_H_

namespace blink {

class ScriptState;

// Makes the page's `console` write an object's contents to the desktop's log
// (LoggedText), where V8 writes `[object Object]`. Before any script runs.
//
// Each function that logs values is wrapped in a native one. That is in no
// stack, so a message still names its caller, and V8's own function still
// gets the values, so DevTools shows them as before. V8's text is made in V8,
// which the series doesn't patch.
void WriteObjectsToTheLog(ScriptState*);

}  // namespace blink

#endif  // THIRD_PARTY_BLINK_RENDERER_MODULES_DOMICILE_DOMICILE_CONSOLE_H_
