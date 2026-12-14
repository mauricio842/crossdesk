// custom: support chat with the support team (see crossdesk-server
// support_chat_store.cpp). Signaling callbacks only queue the messages; the
// UI tick (GuiApplication::SyncSupportChat) applies them.
#include "runtime/gui_runtime.h"

#include "rd_log.h"

namespace crossdesk {

void GuiRuntime::QueueSupportMessage(const nlohmann::json& message) {
  std::lock_guard lock(support_mutex_);
  if (support_events_.size() < 64) support_events_.push_back(message);
}

void GuiRuntime::QueueOperatorMessage(const nlohmann::json& message) {
  std::lock_guard lock(operator_mutex_);
  if (operator_events_.size() < 16) operator_events_.push_back(message);
}

#ifdef _WIN32
// Host side: chat requests from a GUI in another session go out on this
// device's own signaling connection. Replies come back through
// PeerEventHandler, which copies them to this channel.
void GuiRuntime::TickSupportChannel() {
  if (!support_channel_) return;
  for (auto& message : support_channel_->Receive()) {
    try {
      if (message.value("op", std::string()) != "signal" || !peer_) continue;
      const auto text = message.at("message").get<std::string>();
      // Screenshot parts carry 48000 base64 characters; the server accepts
      // signaling messages of up to 64 KB.
      if (text.size() > 64 * 1024) continue;
      const auto request = nlohmann::json::parse(text, nullptr, false);
      if (!request.is_object() || !request.contains("type")) continue;
      const auto& type = request["type"];
      if (type == "support_message" || type == "support_history" ||
          type == "support_image" || type == "operator_logout" ||
          (type.is_string() && IsOperatorMessage(type.get<std::string>()))) {
        if (MiniRtcSendSignalMessage(peer_, text.data(), text.size()) != 0)
          LOG_WARN("Could not forward a relayed support request");
      }
    } catch (const std::exception&) {
      // Malformed local input is ignored.
    }
  }
}
#endif

}  // namespace crossdesk
