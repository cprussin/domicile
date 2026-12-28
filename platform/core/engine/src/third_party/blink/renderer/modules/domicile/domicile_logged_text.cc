// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "third_party/blink/renderer/modules/domicile/domicile_logged_text.h"

#include <algorithm>
#include <cstdint>

#include "third_party/blink/renderer/platform/bindings/v8_binding.h"
#include "third_party/blink/renderer/platform/wtf/text/character_names.h"
#include "third_party/blink/renderer/platform/wtf/text/string_builder.h"
#include "v8/include/v8-array-buffer.h"
#include "v8/include/v8-container.h"
#include "v8/include/v8-context.h"
#include "v8/include/v8-exception.h"
#include "v8/include/v8-json.h"
#include "v8/include/v8-local-handle.h"
#include "v8/include/v8-object.h"
#include "v8/include/v8-primitive.h"

namespace blink {

namespace {

// Past these a value is cut short with `…`. A shell logs from its render loop
// too, and the log is read a line at a time.
constexpr wtf_size_t kMaxLength = 10'000;
constexpr uint32_t kMaxItems = 100;
constexpr size_t kMaxDepth = 5;

// Whether V8 writes `value` as `[object …]`, or as items that could be.
bool HasContents(v8::Local<v8::Value> value) {
  return value->IsObject() && !value->IsProxy() && !value->IsFunction() &&
         !value->IsNativeError() && !value->IsDate() && !value->IsRegExp() &&
         !value->IsBigIntObject() && !value->IsBooleanObject() &&
         !value->IsNumberObject() && !value->IsStringObject() &&
         !value->IsSymbolObject();
}

// Writes values into one text. Each method answers false once the page's
// script threw or was stopped, and nothing more can be written.
class Writer {
  STACK_ALLOCATED();

 public:
  Writer(v8::Isolate* isolate, v8::Local<v8::Context> context)
      : isolate_(isolate), context_(context), inside_(isolate) {}

  // One of the call's own arguments: a string is written as it is.
  bool Argument(v8::Local<v8::Value> value) {
    return value->IsString() ? Text(value.As<v8::String>()) : Value(value);
  }

  void Space() { text_.Append(' '); }

  String Written() { return text_.ToString(); }

 private:
  bool Value(v8::Local<v8::Value> value) {
    if (value->IsString()) {
      return Quoted(value.As<v8::String>());
    }
    if (value->IsSymbol()) {
      text_.Append("Symbol(");
      v8::Local<v8::Value> name = value.As<v8::Symbol>()->Description(isolate_);
      const bool written = !name->IsString() || Text(name.As<v8::String>());
      text_.Append(')');
      return written;
    }
    if (value->IsBigInt()) {
      const bool written = AsString(value);
      text_.Append('n');
      return written;
    }
    if (value->IsProxy()) {
      text_.Append("[object Proxy]");
      return true;
    }
    if (value->IsFunction()) {
      text_.Append("[Function]");
      return true;
    }
    if (!HasContents(value)) {
      return AsString(value);
    }
    return Contents(value.As<v8::Object>());
  }

  bool Contents(v8::Local<v8::Object> object) {
    if (std::ranges::any_of(inside_, [&](v8::Local<v8::Object> outer) {
          return outer == object;
        })) {
      text_.Append("[Circular]");
      return true;
    }
    inside_.push_back(object);
    const bool written = object->IsArray() ? Items(object.As<v8::Array>())
                         : object->IsMap() || object->IsSet()
                             ? Entries(object)
                             : Properties(object);
    inside_.pop_back();
    return written;
  }

  bool Items(v8::Local<v8::Array> array) {
    return List('[', ']', array->Length(), [&](uint32_t index) {
      v8::Local<v8::Value> name;
      return v8::Integer::NewFromUnsigned(isolate_, index)
                 ->ToString(context_)
                 .ToLocal(&name) &&
             Property(array, name.As<v8::Name>());
    });
  }

  // A Map's or a Set's, `Map{"a":1}` and `Set["a"]`.
  bool Entries(v8::Local<v8::Object> object) {
    bool pairs = false;
    v8::Local<v8::Array> entries;
    if (!Text(object->GetConstructorName()) ||
        !object->PreviewEntries(&pairs).ToLocal(&entries)) {
      return false;
    }
    const auto entry = [&](uint32_t index) {
      v8::Local<v8::Value> value;
      return entries->Get(context_, index).ToLocal(&value) && Value(value);
    };
    return pairs ? List('{', '}', entries->Length() / 2,
                        [&](uint32_t index) {
                          if (!entry(index * 2)) {
                            return false;
                          }
                          text_.Append(':');
                          return entry(index * 2 + 1);
                        })
                 : List('[', ']', entries->Length(), entry);
  }

  // The object's own, after the name of its class if it has one.
  bool Properties(v8::Local<v8::Object> object) {
    const String type = ToCoreString(isolate_, object->GetConstructorName());
    if (type != "Object") {
      text_.Append(type);
    }
    if (object->IsArrayBuffer() || object->IsArrayBufferView() ||
        object->IsSharedArrayBuffer()) {
      const size_t bytes =
          object->IsArrayBufferView()
              ? object.As<v8::ArrayBufferView>()->ByteLength()
          : object->IsArrayBuffer()
              ? object.As<v8::ArrayBuffer>()->ByteLength()
              : object.As<v8::SharedArrayBuffer>()->ByteLength();
      text_.Append('(');
      text_.AppendNumber(static_cast<uint64_t>(bytes));
      text_.Append(" bytes)");
      return true;
    }
    v8::Local<v8::Array> names;
    if (!object
             ->GetPropertyNames(context_, v8::KeyCollectionMode::kOwnOnly,
                                static_cast<v8::PropertyFilter>(
                                    v8::ONLY_ENUMERABLE | v8::SKIP_SYMBOLS),
                                v8::IndexFilter::kIncludeIndices,
                                v8::KeyConversionMode::kConvertToString)
             .ToLocal(&names)) {
      return false;
    }
    return List('{', '}', names->Length(), [&](uint32_t index) {
      v8::Local<v8::Value> name;
      if (!names->Get(context_, index).ToLocal(&name) ||
          !Quoted(name.As<v8::String>())) {
        return false;
      }
      text_.Append(':');
      return Property(object, name.As<v8::Name>());
    });
  }

  // `write` for each of `count` things between `open` and `close`.
  template <typename Write>
  bool List(char open, char close, uint32_t count, Write write) {
    text_.Append(open);
    if (count > 0 && inside_.size() > kMaxDepth) {
      CutShort();
    } else {
      for (uint32_t index = 0; index < count; ++index) {
        if (index > 0) {
          text_.Append(',');
        }
        if (index == kMaxItems || text_.length() > kMaxLength) {
          CutShort();
          break;
        }
        if (!write(index)) {
          return false;
        }
      }
    }
    text_.Append(close);
    return true;
  }

  // `object`'s own property `name`, without running its getter.
  bool Property(v8::Local<v8::Object> object, v8::Local<v8::Name> name) {
    v8::Local<v8::Value> found;
    if (!object->GetOwnPropertyDescriptor(context_, name).ToLocal(&found)) {
      return false;
    }
    if (!found->IsObject()) {
      // A hole in an array.
      text_.Append("undefined");
      return true;
    }
    v8::Local<v8::Object> property = found.As<v8::Object>();
    v8::Local<v8::String> value_name = V8AtomicString(isolate_, "value");
    v8::Local<v8::Value> value;
    if (!property->HasOwnProperty(context_, value_name).FromMaybe(false)) {
      text_.Append("[Getter]");
      return true;
    }
    return property->Get(context_, value_name).ToLocal(&value) && Value(value);
  }

  bool Quoted(v8::Local<v8::String> string) {
    v8::Local<v8::String> quoted;
    return v8::JSON::Stringify(context_, string).ToLocal(&quoted) &&
           Text(quoted);
  }

  bool AsString(v8::Local<v8::Value> value) {
    v8::Local<v8::String> string;
    return value->ToString(context_).ToLocal(&string) && Text(string);
  }

  bool Text(v8::Local<v8::String> string) {
    const String text = ToCoreString(isolate_, string);
    if (text.length() > kMaxLength) {
      text_.Append(text, 0, kMaxLength);
      CutShort();
    } else {
      text_.Append(text);
    }
    return true;
  }

  void CutShort() { text_.Append(uchar::kHorizontalEllipsis); }

  v8::Isolate* const isolate_;
  const v8::Local<v8::Context> context_;
  // The objects being written, outermost first.
  v8::LocalVector<v8::Object> inside_;
  StringBuilder text_;
};

}  // namespace

String LoggedText(v8::Isolate* isolate,
                  v8::Local<v8::Context> context,
                  base::span<const v8::Local<v8::Value>> arguments) {
  if (std::ranges::none_of(arguments, HasContents)) {
    return String();
  }
  // An error's own toString can throw, and so can another site's window.
  v8::TryCatch caught(isolate);
  Writer writer(isolate, context);
  bool first = true;
  for (v8::Local<v8::Value> argument : arguments) {
    if (!first) {
      writer.Space();
    }
    first = false;
    if (!writer.Argument(argument)) {
      return String();
    }
  }
  return writer.Written();
}

}  // namespace blink
