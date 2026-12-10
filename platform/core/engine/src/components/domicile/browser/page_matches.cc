// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/page_matches.h"

#include "base/json/string_escape.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/utf_string_conversions.h"

namespace domicile {

std::u16string CountMatchesScript(std::string_view selector) {
  return base::UTF8ToUTF16(
      base::StrCat({"document.querySelectorAll(",
                    base::GetQuotedJSONString(selector), ").length"}));
}

std::optional<int32_t> CountFrom(const base::Value& result) {
  return result.is_int() ? std::make_optional(result.GetInt()) : std::nullopt;
}

std::u16string ClickMatchScript(std::string_view selector) {
  return base::UTF8ToUTF16(base::StrCat(
      {"((selector) => {"
       "const element = [...document.querySelectorAll(selector)]"
       ".find((each) => each.checkVisibility());"
       "if (element === undefined) { return false; }"
       "element.scrollIntoView({ block: 'nearest', inline: 'nearest' });"
       "const box = element.getBoundingClientRect();"
       "const at = { bubbles: true, cancelable: true, composed: true,"
       " button: 0, clientX: box.left + box.width / 2,"
       " clientY: box.top + box.height / 2 };"
       "const pointer = { ...at, isPrimary: true, pointerId: 1,"
       " pointerType: 'mouse' };"
       "element.dispatchEvent(new PointerEvent('pointerdown',"
       " { ...pointer, buttons: 1 }));"
       "element.dispatchEvent(new MouseEvent('mousedown',"
       " { ...at, buttons: 1 }));"
       "element.dispatchEvent(new PointerEvent('pointerup', pointer));"
       "element.dispatchEvent(new MouseEvent('mouseup', at));"
       "element.dispatchEvent(new MouseEvent('click', at));"
       "return true;"
       "})(",
       base::GetQuotedJSONString(selector), ")"}));
}

std::optional<bool> ClickedFrom(const base::Value& result) {
  return result.is_bool() ? std::make_optional(result.GetBool()) : std::nullopt;
}

std::u16string ElementAtScript(int32_t x, int32_t y) {
  // The structural path, ':root > body > div:nth-of-type(2) > a', names one
  // element by construction, so it closes the list unchecked and the list is
  // never empty. The rest are each kept only when they match one element.
  return base::UTF8ToUTF16(base::StrCat(
      {"((x, y) => {"
       "const found = document.elementFromPoint(x, y);"
       "if (found === null) { return JSON.stringify(null); }"
       "const unique = (selector) =>"
       " document.querySelectorAll(selector).length === 1;"
       "const step = (element) => {"
       "const parent = element.parentElement;"
       "if (parent === null) { return ':root'; }"
       "const tag = CSS.escape(element.localName);"
       "const kin = [...parent.children]"
       ".filter((each) => each.localName === element.localName);"
       "return kin.length === 1 ? tag"
       " : tag + ':nth-of-type(' + (kin.indexOf(element) + 1) + ')';"
       "};"
       "const path = (element) => {"
       "const steps = [];"
       "for (let each = element; each !== null; each = each.parentElement) {"
       " steps.unshift(step(each)); }"
       "return steps.join(' > ');"
       "};"
       "const candidates = (element) => {"
       "const tag = CSS.escape(element.localName);"
       "const named = ['data-testid', 'data-test', 'data-cy', 'name']"
       ".filter((name) => element.hasAttribute(name))"
       ".map((name) => tag + '[' + name + '=\"'"
       " + CSS.escape(element.getAttribute(name)) + '\"]');"
       "const classes = [...element.classList].slice(0, 3)"
       ".map((each) => '.' + CSS.escape(each)).join('');"
       "return [...(element.id === '' ? [] : ['#' + CSS.escape(element.id)]),"
       " ...named, ...(classes === '' ? [] : [tag + classes])];"
       "};"
       "const describe = (element) => {"
       "const box = element.getBoundingClientRect();"
       "return { tag: element.localName,"
       " box: { x: box.x, y: box.y, width: box.width, height: box.height },"
       " selectors: [...candidates(element).filter(unique).slice(0, 5),"
       " path(element)] };"
       "};"
       "const ancestors = [];"
       "for (let each = found.parentElement;"
       " each !== null && ancestors.length < 10; each = each.parentElement) {"
       " ancestors.push(describe(each)); }"
       "return JSON.stringify({ ...describe(found), ancestors });"
       "})(",
       base::NumberToString(x), ",", base::NumberToString(y), ")"}));
}

std::optional<std::string> ElementFrom(const base::Value& result) {
  return result.is_string() ? std::make_optional(result.GetString())
                            : std::nullopt;
}

}  // namespace domicile
