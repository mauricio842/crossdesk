// custom: support chat with the support team (see crossdesk-server
// support_chat_store.cpp). Signaling callbacks only queue the messages; the
// UI tick (GuiApplication::SyncSupportChat) applies them.
#include "runtime/gui_runtime.h"

namespace crossdesk {

void GuiRuntime::QueueSupportMessage(const nlohmann::json& message) {
  std::lock_guard lock(support_mutex_);
  if (support_events_.size() < 64) support_events_.push_back(message);
}

}  // namespace crossdesk
