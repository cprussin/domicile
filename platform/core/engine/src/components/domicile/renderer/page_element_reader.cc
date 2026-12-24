// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/renderer/page_element_reader.h"

#include <algorithm>
#include <cstdint>
#include <memory>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/check.h"
#include "base/functional/bind.h"
#include "base/strings/string_split.h"
#include "base/strings/string_util.h"
#include "base/time/time.h"
#include "components/domicile/renderer/css_selectors.h"
#include "third_party/blink/public/platform/web_string.h"
#include "third_party/blink/public/web/web_ax_context.h"
#include "third_party/blink/public/web/web_ax_object.h"
#include "third_party/blink/public/web/web_document.h"
#include "third_party/blink/public/web/web_domicile_role_name.h"
#include "third_party/blink/public/web/web_frame_widget.h"
#include "third_party/blink/public/web/web_hit_test_result.h"
#include "third_party/blink/public/web/web_local_frame.h"
#include "third_party/blink/public/web/web_node.h"
#include "ui/accessibility/ax_mode.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/size.h"

namespace domicile {
namespace {

// How long after a read the accessibility tree is kept.
constexpr base::TimeDelta kKeepAccessibleFor = base::Seconds(10);

// The longest path tried. A longer one is past kMaxPageElementSelector.
constexpr size_t kMaxSteps = 128;

// What separates an element's classes, as HTML says: not every ASCII space.
constexpr char kClassSeparators[] = " \t\n\f\r";

// `text` as UTF-8, with U+FFFD for half of a surrogate pair, which a page can
// write and UTF-8 cannot.
std::string Utf8(const blink::WebString& text) {
  return text.Utf8(blink::WebString::Utf8ConversionMode::kStrictReplacingErrors);
}

// `text` cut to `most` bytes, at a character.
std::string Cut(const std::string& text, uint32_t most) {
  return std::string(base::TruncateUTF8ToByteSize(text, most));
}

// `text`, or nothing when a selector of it would be too long to send.
std::string Short(std::string text) {
  return text.size() > mojom::kMaxPageElementSelector ? std::string()
                                                      : std::move(text);
}

// The element around `element`, through a shadow root to its host, or null.
blink::WebElement Around(const blink::WebElement& element) {
  blink::WebNode node = element.ParentOrShadowHostNode();
  while (!node.IsNull() && !node.IsElementNode()) {
    node = node.ParentOrShadowHostNode();
  }
  return node.IsNull() ? blink::WebElement()
                       : node.DynamicTo<blink::WebElement>();
}

// The page's own element: `element`, or the one it is a part of when the
// engine made it.
blink::WebElement PagesOwn(blink::WebElement element) {
  while (!element.IsNull() && element.IsInUserAgentShadowRoot()) {
    element = element.OwnerShadowHost();
  }
  return element;
}

std::string TagOf(const blink::WebElement& element) {
  const blink::WebString tag = element.TagName();
  return element.HasHTMLTagName(tag) ? base::ToLowerASCII(Utf8(tag))
                                     : Utf8(tag);
}

SelectorTraits TraitsOf(const blink::WebElement& element) {
  SelectorTraits traits{.tag = TagOf(element),
                        .id = Short(Utf8(element.GetIdAttribute()))};
  const auto take = [&](std::string_view name) {
    std::string value = Short(
        Utf8(element.GetAttribute(blink::WebString::FromUtf8(name))));
    if (!value.empty()) {
      traits.attributes.emplace_back(name, std::move(value));
    }
  };
  for (const std::string_view name : kTestAttributes) {
    take(name);
  }
  take("name");
  take("aria-label");
  traits.classes = base::SplitString(
      Utf8(element.GetAttribute(blink::WebString::FromUtf8("class"))),
      kClassSeparators, base::KEEP_WHITESPACE, base::SPLIT_WANT_NONEMPTY);
  return traits;
}

// Whether `selector` is short enough to send, and matches `element` alone.
bool MatchesOnly(const blink::WebElement& element,
                 const std::string& selector) {
  if (selector.empty() || selector.size() > mojom::kMaxPageElementSelector) {
    return false;
  }
  const std::vector<blink::WebElement> matches =
      element.GetDocument().QuerySelectorAll(
          blink::WebString::FromUtf8(selector));
  return matches.size() == 1 && matches[0].Equals(element);
}

// `element`'s place among its parent's elements, from 1.
int PlaceOf(const blink::WebElement& element) {
  int place = 1;
  for (blink::WebNode before = element.PreviousSibling(); !before.IsNull();
       before = before.PreviousSibling()) {
    if (before.IsElementNode()) {
      ++place;
    }
  }
  return place;
}

// The path to `element` from the nearest element around it with an id of its
// own, or from the root. Empty for one too deep to name.
std::string PathTo(const blink::WebElement& element) {
  std::vector<SelectorStep> steps;
  blink::WebElement at = element;
  std::string anchor = ":root";
  while (true) {
    const blink::WebNode parent = at.ParentNode();
    if (parent.IsNull() || !parent.IsElementNode()) {
      break;
    }
    if (steps.size() == kMaxSteps) {
      return std::string();
    }
    steps.push_back({.tag = TagOf(at), .place = PlaceOf(at)});
    at = parent.DynamicTo<blink::WebElement>();
    const std::string id = Short(Utf8(at.GetIdAttribute()));
    if (!id.empty()) {
      const std::string by_id = "#" + CssIdentifier(id);
      if (MatchesOnly(at, by_id)) {
        anchor = by_id;
        break;
      }
    }
  }
  std::ranges::reverse(steps);
  return SelectorPath(anchor, steps);
}

std::vector<std::string> SelectorsOf(const blink::WebElement& element,
                                     const SelectorTraits& traits) {
  std::vector<std::string> selectors;
  for (std::string& candidate : SelectorCandidates(traits)) {
    // One is left for the path, which names what nothing else does.
    if (selectors.size() == mojom::kMaxPageElementSelectors - 1) {
      break;
    }
    if (MatchesOnly(element, candidate)) {
      selectors.push_back(std::move(candidate));
    }
  }
  std::string path = PathTo(element);
  if (MatchesOnly(element, path)) {
    selectors.push_back(std::move(path));
  }
  return selectors;
}

std::string SimilarTo(const blink::WebElement& element,
                      const SelectorTraits& traits) {
  for (std::string& candidate : SimilarCandidates(traits)) {
    if (candidate.size() > mojom::kMaxPageElementSelector) {
      continue;
    }
    const std::vector<blink::WebElement> matches =
        element.GetDocument().QuerySelectorAll(
            blink::WebString::FromUtf8(candidate));
    // A name that is not UTF-8 selects others than its own.
    if (matches.size() > 1 &&
        std::ranges::any_of(matches, [&](const blink::WebElement& match) {
          return match.Equals(element);
        })) {
      return std::move(candidate);
    }
  }
  return std::string();
}

// The part of the page the window shows, in DIPs.
gfx::RectF ViewOf(blink::WebFrameWidget& widget) {
  return widget.BlinkSpaceToDIPs(
      gfx::RectF(gfx::Rect(widget.VisibleViewportSize())));
}

}  // namespace

PageElementReader::PageElementReader(blink::WebLocalFrame& frame)
    : frame_(frame) {}

PageElementReader::~PageElementReader() = default;

blink::WebElement PageElementReader::At(const gfx::PointF& at) const {
  blink::WebFrameWidget* widget = frame_->FrameWidget();
  CHECK(widget);
  // A hit test past the edge finds the root element.
  if (!ViewOf(*widget).Contains(at)) {
    return blink::WebElement();
  }
  blink::WebElement hit =
      widget->HitTestResultAt(widget->DIPsToBlinkSpace(at)).GetElement();
  // A hit reaches into a frame of this process. Its contents are never the
  // answer: the element that embeds it is.
  while (!hit.IsNull() && !hit.GetDocument().Equals(frame_->GetDocument())) {
    const blink::WebLocalFrame* inside = hit.GetDocument().GetFrame();
    hit = inside ? inside->FrameOwnerElement() : blink::WebElement();
  }
  return PagesOwn(hit);
}

blink::WebElement PageElementReader::For(int32_t ref) const {
  const blink::WebNode node = blink::WebNode::FromDomNodeId(ref);
  // The id may name a node of any document in this process.
  return node.IsNull() || !node.IsElementNode() || !node.IsConnected() ||
                 !node.GetDocument().Equals(frame_->GetDocument())
             ? blink::WebElement()
             : PagesOwn(node.DynamicTo<blink::WebElement>());
}

mojom::PointedElementPtr PageElementReader::Describe(
    const blink::WebElement& element) {
  KeepAccessible();
  auto pointed = mojom::PointedElement::New();
  pointed->element = Read(element);
  for (blink::WebElement around = Around(element);
       !around.IsNull() &&
       pointed->ancestors.size() < mojom::kMaxPageElementAncestors;
       around = Around(around)) {
    pointed->ancestors.push_back(Read(around));
  }
  // A document's selectors do not reach into a shadow tree.
  if (element.OwnerShadowHost().IsNull()) {
    const SelectorTraits traits = TraitsOf(element);
    pointed->selectors = SelectorsOf(element, traits);
    pointed->similar = SimilarTo(element, traits);
  }
  return pointed;
}

gfx::RectF PageElementReader::BoxOf(const blink::WebElement& element) const {
  return frame_->FrameWidget()->BlinkSpaceToDIPs(
      gfx::RectF(element.BoundsInWidget()));
}

mojom::PageOutlinesPtr PageElementReader::Outline(
    const std::vector<int32_t>& refs,
    const std::string& selector) const {
  auto outlines = mojom::PageOutlines::New();
  for (const int32_t ref : refs) {
    const blink::WebElement element = For(ref);
    const gfx::RectF box = element.IsNull() ? gfx::RectF() : BoxOf(element);
    if (!box.IsEmpty()) {
      outlines->elements.push_back(mojom::ElementOutline::New(ref, box));
    }
  }
  if (!selector.empty()) {
    const std::vector<blink::WebElement> matches =
        frame_->GetDocument().QuerySelectorAll(
            blink::WebString::FromUtf8(selector));
    outlines->total = static_cast<int32_t>(matches.size());
    const gfx::RectF view = ViewOf(*frame_->FrameWidget());
    for (const blink::WebElement& match : matches) {
      if (outlines->matches.size() == mojom::kMaxOutlinedMatches) {
        break;
      }
      const gfx::RectF box = BoxOf(match);
      if (box.Intersects(view)) {
        outlines->matches.push_back(box);
      }
    }
  }
  return outlines;
}

mojom::PageElementPtr PageElementReader::Read(
    const blink::WebElement& element) {
  auto read = mojom::PageElement::New();
  read->ref = element.GetDomNodeId();
  read->tag = Cut(TagOf(element), mojom::kMaxPageElementTag);
  read->box = BoxOf(element);
  const blink::WebAXObject accessible =
      blink::WebAXObject::FromWebNode(element, /*update_layout=*/true);
  if (!accessible.IsNull() && !accessible.IsDetached()) {
    read->role =
        Cut(Utf8(blink::DomicileRoleName(accessible)), mojom::kMaxPageElementRole);
    read->name = Cut(base::CollapseWhitespaceASCII(
                         Utf8(accessible.GetName()),
                         /*trim_sequences_with_line_breaks=*/false),
                     mojom::kMaxPageElementName);
  }
  return read;
}

void PageElementReader::KeepAccessible() {
  if (!accessible_ || !accessible_->HasActiveDocument()) {
    accessible_ = std::make_unique<blink::WebAXContext>(frame_->GetDocument(),
                                                        ui::kAXModeBasic);
  }
  drop_accessible_.Start(FROM_HERE, kKeepAccessibleFor,
                         base::BindOnce(&PageElementReader::DropAccessible,
                                        base::Unretained(this)));
}

void PageElementReader::DropAccessible() {
  accessible_.reset();
}

}  // namespace domicile
