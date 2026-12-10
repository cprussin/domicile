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

std::u16string ElementAtScript(int32_t x, int32_t y, double zoom) {
  // The page's markup can shadow a form's or the document's members in every
  // world, this one included: a <form> holding <input name="children"> makes
  // form.children that input. So each read goes through the prototypes.
  // The point and the boxes are the view's pixels, and the page's CSS pixels
  // are those over its zoom: the point is divided by it, each box multiplied.
  // The structural path, ':root > body > div:nth-child(2) > a', names one
  // element, since each step is its parent's only child with its tag or
  // gives its position. So it closes the list unchecked and the list is never
  // empty. The rest are each kept only when they match one element.
  return base::UTF8ToUTF16(base::StrCat(
      {"((x, y, zoom) => {"
       "const call = (method) => (target, ...args) =>"
       " Reflect.apply(method, target, args);"
       "const read = (type, name) =>"
       " call(Object.getOwnPropertyDescriptor(type.prototype, name).get);"
       "const parentOf = read(Node, 'parentElement');"
       "const childrenOf = read(Element, 'children');"
       "const tagOf = read(Element, 'localName');"
       "const idOf = read(Element, 'id');"
       "const classesOf = read(Element, 'classList');"
       "const hasAttribute = call(Element.prototype.hasAttribute);"
       "const getAttribute = call(Element.prototype.getAttribute);"
       "const boxOf = call(Element.prototype.getBoundingClientRect);"
       "const elementFromPoint = call(Document.prototype.elementFromPoint);"
       "const querySelectorAll = call(Document.prototype.querySelectorAll);"
       "const found = elementFromPoint(document, x / zoom, y / zoom);"
       "if (found === null) { return JSON.stringify(null); }"
       "const unique = (selector) =>"
       " querySelectorAll(document, selector).length === 1;"
       "const step = (element) => {"
       "const parent = parentOf(element);"
       "if (parent === null) { return ':root'; }"
       "const siblings = [...childrenOf(parent)];"
       "const tag = CSS.escape(tagOf(element));"
       "const kin = siblings.filter((each) => tagOf(each) === tagOf(element));"
       "return kin.length === 1 ? tag"
       " : tag + ':nth-child(' + (siblings.indexOf(element) + 1) + ')';"
       "};"
       "const path = (element) => {"
       "const steps = [];"
       "for (let each = element; each !== null; each = parentOf(each)) {"
       " steps.unshift(step(each)); }"
       "return steps.join(' > ');"
       "};"
       "const candidates = (element) => {"
       "const tag = CSS.escape(tagOf(element));"
       "const id = idOf(element);"
       "const named = ['data-testid', 'data-test', 'data-cy', 'name']"
       ".filter((name) => hasAttribute(element, name))"
       ".map((name) => tag + '[' + name + '=\"'"
       " + CSS.escape(getAttribute(element, name)) + '\"]');"
       "const classes = [...classesOf(element)].slice(0, 3)"
       ".map((each) => '.' + CSS.escape(each)).join('');"
       "return [...(id === '' ? [] : ['#' + CSS.escape(id)]),"
       " ...named, ...(classes === '' ? [] : [tag + classes])];"
       "};"
       "const describe = (element) => {"
       "const box = boxOf(element);"
       "return { box: { height: box.height * zoom, width: box.width * zoom,"
       " x: box.x * zoom, y: box.y * zoom },"
       " selectors: [...candidates(element).filter(unique).slice(0, 5),"
       " path(element)], tag: tagOf(element) };"
       "};"
       "const ancestors = [];"
       "for (let each = parentOf(found);"
       " each !== null && ancestors.length < 10; each = parentOf(each)) {"
       " ancestors.push(describe(each)); }"
       "return JSON.stringify({ ...describe(found), ancestors });"
       "})(",
       base::NumberToString(x), ",", base::NumberToString(y), ",",
       base::NumberToString(zoom), ")"}));
}

std::optional<std::string> ElementFrom(const base::Value& result) {
  return result.is_string() ? std::make_optional(result.GetString())
                            : std::nullopt;
}

}  // namespace domicile
