// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/private_areas.h"

#include <string>
#include <vector>

#include "base/json/json_writer.h"
#include "base/strings/strcat.h"
#include "ui/gfx/geometry/rect_conversions.h"
#include "ui/gfx/geometry/rect_f.h"

namespace domicile {

const char16_t kMarkedPrivateScript[] = uR"JS((() => {
  // How far `style`'s box shadows and outline draw past its border box:
  // [left, top, right, bottom].
  const reach = (style) => {
    // Commas inside a color's parentheses don't split shadows.
    const shadows =
      style.boxShadow === "none"
        ? []
        : style.boxShadow
            .split(/,(?![^(]*\))/)
            .filter((shadow) => !/\binset\b/.test(shadow))
            .map((shadow) => {
              const [x = 0, y = 0, blur = 0, spread = 0] = (
                shadow.replace(/\([^)]*\)/g, "").match(/-?[\d.]+(?=px)/g) ??
                []
              ).map(Number);
              const out = blur + spread;
              return [out - x, out - y, out + x, out + y];
            });
    const outline =
      style.outlineStyle === "none"
        ? 0
        : parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    return [0, 1, 2, 3].map((side) =>
      Math.max(0, outline, ...shadows.map((shadow) => shadow[side])),
    );
  };
  // A clip that leaves nothing.
  const EMPTY = { left: 0, top: 0, right: 0, bottom: 0 };
  // `box` cut to `clip`, or undefined where nothing is left.
  const cut = (box, clip) => {
    const left = clip === undefined ? box.left : Math.max(box.left, clip.left);
    const top = clip === undefined ? box.top : Math.max(box.top, clip.top);
    const right =
      clip === undefined ? box.right : Math.min(box.right, clip.right);
    const bottom =
      clip === undefined ? box.bottom : Math.min(box.bottom, clip.bottom);
    return right > left && bottom > top
      ? { left, top, right, bottom }
      : undefined;
  };
  // Whether `style` takes its element out of flow, so what clips it is its
  // containing block's, not known here.
  const outOfFlow = (style) =>
    style.position === "absolute" || style.position === "fixed";
  // Whether `style` clips its element's descendants to its box.
  const clips = (style) =>
    style.overflowX !== "visible" || style.overflowY !== "visible";
  // Whether `element` is drawn, not under `opacity: 0` or
  // `visibility: hidden`.
  const drawn = (element) =>
    element.checkVisibility({
      opacityProperty: true,
      visibilityProperty: true,
    });
  // What `element`'s in-flow ancestors clip it to, through shadow roots, or
  // undefined where none does.
  const clipOf = (element) => {
    const parent = outOfFlow(getComputedStyle(element))
      ? undefined
      : (element.parentElement ?? element.parentNode?.host);
    if (parent === undefined) {
      return undefined;
    }
    const above = clipOf(parent);
    return clips(getComputedStyle(parent))
      ? (cut(parent.getBoundingClientRect(), above) ?? EMPTY)
      : above;
  };
  // The boxes `node` and its descendants draw, cut to `clip`.
  const paint = (node, clip) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = cut(range.getBoundingClientRect(), clip);
      // A text node right in a shadow root has its host for a parent.
      const parent = node.parentElement ?? node.parentNode.host;
      return box !== undefined && drawn(parent) ? [box] : [];
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return [];
    }
    const style = getComputedStyle(node);
    const own = outOfFlow(style) ? undefined : clip;
    const box = node.getBoundingClientRect();
    const [left, top, right, bottom] = reach(style);
    const grown = cut(
      {
        left: box.left - left,
        top: box.top - top,
        right: box.right + right,
        bottom: box.bottom + bottom,
      },
      own,
    );
    const inner = clips(style) ? (cut(box, own) ?? EMPTY) : own;
    const children = [
      ...node.childNodes,
      ...(node.shadowRoot === null ? [] : node.shadowRoot.childNodes),
    ];
    return [
      ...(grown !== undefined && drawn(node) ? [grown] : []),
      ...children.flatMap((child) => paint(child, inner)),
    ];
  };
  // What `element` draws, as [x, y, width, height], or undefined where it
  // draws nothing.
  const area = (element) => {
    const boxes = paint(element, clipOf(element));
    if (boxes.length === 0) {
      return undefined;
    }
    const left = Math.min(...boxes.map((box) => box.left));
    const top = Math.min(...boxes.map((box) => box.top));
    const right = Math.max(...boxes.map((box) => box.right));
    const bottom = Math.max(...boxes.map((box) => box.bottom));
    return [left, top, right - left, bottom - top];
  };
  const visit = (root) =>
    [...root.querySelectorAll("*")].flatMap((element) => [
      ...(element.hasAttribute("data-domicile-private")
        ? [area(element)].filter((found) => found !== undefined)
        : []),
      ...(element.shadowRoot === null ? [] : visit(element.shadowRoot)),
    ]);
  return visit(document);
})())JS";

base::expected<std::vector<gfx::Rect>, std::string> MarkedPrivateAreas(
    const base::Value& said) {
  const auto unexpected = [&said]() {
    return base::unexpected(
        base::StrCat({"the shell's page did not say where it shows private "
                      "pages: it answered ",
                      base::WriteJson(said).value_or("nothing")}));
  };
  if (!said.is_list()) {
    return unexpected();
  }
  std::vector<gfx::Rect> areas;
  for (const base::Value& box : said.GetList()) {
    if (!box.is_list() || box.GetList().size() != 4) {
      return unexpected();
    }
    const base::ListValue& sides = box.GetList();
    for (const base::Value& side : sides) {
      if (!side.is_int() && !side.is_double()) {
        return unexpected();
      }
    }
    areas.push_back(gfx::ToEnclosingRect(gfx::RectF(
        sides[0].GetDouble(), sides[1].GetDouble(), sides[2].GetDouble(),
        sides[3].GetDouble())));
  }
  return areas;
}

}  // namespace domicile
