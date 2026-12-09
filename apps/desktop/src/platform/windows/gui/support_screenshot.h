// custom: screenshot for the support chat (Windows).
#ifndef _SUPPORT_SCREENSHOT_H_
#define _SUPPORT_SCREENSHOT_H_

#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace crossdesk {

struct SupportScreenshot {
  std::string jpeg;                   // at most max_bytes
  std::vector<uint8_t> preview_rgba;  // small preview for the chat window
  uint32_t preview_width = 0;
  uint32_t preview_height = 0;
};

// Captures all monitors of the current session (what this user sees) as a
// JPEG no larger than max_bytes. Returns false if it cannot.
bool CaptureSupportScreenshot(SupportScreenshot* out, size_t max_bytes);

}  // namespace crossdesk

#endif
