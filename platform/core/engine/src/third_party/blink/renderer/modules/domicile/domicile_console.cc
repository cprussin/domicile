// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "third_party/blink/renderer/modules/domicile/domicile_console.h"

#include <tuple>

#include "base/auto_reset.h"
#include "third_party/blink/renderer/bindings/core/v8/script_function.h"
#include "third_party/blink/renderer/bindings/core/v8/v8_binding_for_core.h"
#include "third_party/blink/renderer/bindings/core/v8/v8_microtasks_scope.h"
#include "third_party/blink/renderer/core/frame/frame_console.h"
#include "third_party/blink/renderer/core/frame/local_dom_window.h"
#include "third_party/blink/renderer/core/frame/local_frame.h"
#include "third_party/blink/renderer/modules/domicile/domicile_logged_text.h"
#include "third_party/blink/renderer/platform/bindings/script_state.h"
#include "third_party/blink/renderer/platform/bindings/trace_wrapper_v8_reference.h"
#include "third_party/blink/renderer/platform/bindings/v8_binding.h"
#include "third_party/blink/renderer/platform/heap/garbage_collected.h"
#include "third_party/blink/renderer/platform/wtf/text/wtf_string.h"

namespace blink {

namespace {

// The ones that log the values they are given, as they are.
constexpr const char* kLogging[] = {"debug", "error", "info",
                                    "log",   "trace", "warn"};

// One of the console's functions, with what the log says of each call.
class LoggingFunction final : public ScriptFunction {
 public:
  LoggingFunction(v8::Isolate* isolate, v8::Local<v8::Function> v8s)
      : v8s_(isolate, v8s) {}

  void CallRaw(ScriptState* script_state,
               const v8::FunctionCallbackInfo<v8::Value>& info) override {
    v8::Isolate* isolate = script_state->GetIsolate();
    v8::Local<v8::Context> context = script_state->GetContext();
    v8::LocalVector<v8::Value> arguments(isolate);
    for (int index = 0; index < info.Length(); ++index) {
      arguments.push_back(info[index]);
    }
    LocalDOMWindow* window = ToLocalDOMWindow(context);
    LocalFrame* frame = window ? window->GetFrame() : nullptr;
    if (!frame) {
      return;
    }
    // V8 reports a page's messages to its local root's console.
    const base::AutoReset<String> logged =
        frame->LocalFrameRoot().Console().LogAs(
            LoggedText(isolate, context, arguments));
    // It returns nothing, and an exception is the caller's.
    std::ignore = v8s_.Get(isolate)->Call(context, info.This(),
                                          static_cast<int>(arguments.size()),
                                          arguments.data());
  }

  void Trace(Visitor* visitor) const override {
    visitor->Trace(v8s_);
    ScriptFunction::Trace(visitor);
  }

 private:
  const TraceWrapperV8Reference<v8::Function> v8s_;
};

}  // namespace

void WriteObjectsToTheLog(ScriptState* script_state) {
  v8::Isolate* isolate = script_state->GetIsolate();
  v8::Local<v8::Context> context = script_state->GetContext();
  // Object::Set can run script, so V8 checks that a microtasks scope is open.
  V8DoNotRunMicrotasksScope microtasks_scope(script_state);
  v8::Local<v8::Object> console =
      context->Global()
          ->Get(context, V8AtomicString(isolate, "console"))
          .ToLocalChecked()
          .As<v8::Object>();
  for (const char* name : kLogging) {
    v8::Local<v8::String> key = V8AtomicString(isolate, name);
    v8::Local<v8::Function> v8s =
        console->Get(context, key).ToLocalChecked().As<v8::Function>();
    v8::Local<v8::Function> logging =
        MakeGarbageCollected<LoggingFunction>(isolate, v8s)
            ->ToV8Function(script_state);
    logging->SetName(key);
    CHECK(console->Set(context, key, logging).FromJust());
  }
}

}  // namespace blink
