// custom: attended access requests (see crossdesk-server access_request.cpp).
#include "runtime/gui_runtime.h"

#include <algorithm>

#include "rd_log.h"

namespace crossdesk {

void GuiRuntime::QueueAccessMessage(const nlohmann::json& message) {
  try {
    const auto type = message.value("type", std::string());
    std::lock_guard lock(access_mutex_);
    if (type == "access_request") {
      const auto id = message.value("request_id", std::string());
      if (id.empty() || id.size() > 64 || incoming_access_requests_.size() >= 8)
        return;
      const int timeout = std::clamp(message.value("timeout", 30), 5, 60);
      incoming_access_requests_.push_back(
          {id, message.value("controller_id", std::string()).substr(0, 64),
           message.value("controller_name", std::string()).substr(0, 64),
           std::chrono::steady_clock::now() + std::chrono::seconds(timeout)});
      LOG_INFO("Incoming access request from [{}]",
               incoming_access_requests_.back().controller_id);
    } else if (type == "access_cancel") {
      const auto id = message.value("request_id", std::string());
      std::erase_if(incoming_access_requests_,
                    [&](const auto& item) { return item.request_id == id; });
      if (!id.empty() && cancelled_access_requests_.size() < 32)
        cancelled_access_requests_.push_back(id);
    } else if (type == "access_response") {
      const auto remote = message.value("transmission_id", std::string());
      if (remote.empty() || remote.size() > 64) return;
      access_results_[remote] = {message.value("status", std::string()),
                                 message.value("code", std::string())};
    }
  } catch (const std::exception&) {
    // Malformed signaling input never escapes the callback.
  }
}

}  // namespace crossdesk
