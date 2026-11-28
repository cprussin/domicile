// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/agent_input_lines.h"

#include <string>
#include <variant>
#include <vector>

namespace domicile {

namespace {

// Each of the agent's events as the browser's pages take it.
void Take(const wire::AgentPageInputPointer& pointer, AgentPageInput& read) {
  read.kind = AgentPageInput::Kind::kPointer;
  read.at = gfx::PointF(pointer.x, pointer.y);
}

void Take(const wire::AgentPageInputButton& button, AgentPageInput& read) {
  read.kind = AgentPageInput::Kind::kButton;
  read.code = button.button;
  read.pressed = button.pressed;
}

void Take(const wire::AgentPageInputScroll& scroll, AgentPageInput& read) {
  read.kind = AgentPageInput::Kind::kScroll;
  read.scroll = gfx::Vector2dF(scroll.dx, scroll.dy);
}

void Take(const wire::AgentPageInputKey& key, AgentPageInput& read) {
  read.kind = AgentPageInput::Kind::kKey;
  read.code = key.keycode;
  read.pressed = key.pressed;
}

void Take(const wire::AgentPageInputFocus& focus, AgentPageInput& read) {
  read.kind = AgentPageInput::Kind::kFocus;
  read.window = focus.window;
}

void Take(const wire::AgentPageInputLeave&, AgentPageInput& read) {
  read.kind = AgentPageInput::Kind::kLeave;
}

void Take(const wire::AgentPageInputBlur&, AgentPageInput& read) {
  read.kind = AgentPageInput::Kind::kBlur;
}

void Take(const wire::AgentPageInputLetGo&, AgentPageInput& read) {
  read.kind = AgentPageInput::Kind::kLetGo;
}

void Take(const wire::AgentPageInputGone&, AgentPageInput& read) {
  read.kind = AgentPageInput::Kind::kGone;
}

}  // namespace

AgentPageInput AgentInputOf(const wire::HostLineAgentInput& line) {
  AgentPageInput read;
  read.serial = line.serial;
  read.seat = line.seat;
  read.quiet = line.quiet.value_or(false);
  read.barred = line.barred.value_or(std::vector<std::string>());
  std::visit([&read](const auto& event) { Take(event, read); }, line.input);
  return read;
}

base::DictValue AgentInputReachedMessage(
    uint64_t serial,
    const std::optional<std::string>& window,
    const std::optional<std::string>& refused) {
  base::DictValue message;
  message.Set("type", "agent_input_reached");
  // A double, which JSON writes with a `.0`, or in exponent form once it is
  // large (a clock serial is); either reads back whole in the compositor, as
  // a serial stays under 2^53.
  message.Set("serial", static_cast<double>(serial));
  if (window) {
    message.Set("window", *window);
  }
  if (refused) {
    message.Set("refused", *refused);
  }
  return message;
}

base::DictValue PersonInAgentsWindowMessage(const std::string& seat,
                                            const std::string& window,
                                            bool keyboard) {
  base::DictValue message;
  message.Set("type", "person_in_agents_window");
  message.Set("seat", seat);
  message.Set("window", window);
  message.Set("keyboard", keyboard);
  return message;
}

}  // namespace domicile
