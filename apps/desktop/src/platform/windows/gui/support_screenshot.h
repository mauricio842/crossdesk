// custom: screenshot for the support chat (Windows).
#ifndef _SUPPORT_SCREENSHOT_H_
#define _SUPPORT_SCREENSHOT_H_

#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace crossdesk {

enum class SupportScreenshotStatus { kOk, kCancelled, kFailed };

struct SupportScreenshot {
  SupportScreenshotStatus status = SupportScreenshotStatus::kFailed;
  std::string jpeg;                   // at most max_bytes
  std::vector<uint8_t> preview_rgba;  // small preview for the chat window
  uint32_t preview_width = 0;
  uint32_t preview_height = 0;
};

// Freezes all monitors of the current session, lets the user drag a rectangle
// over them (Enter takes everything, Esc or a right click cancels) and encodes
// the selection as a JPEG no larger than max_bytes. hint is UTF-8 text shown
// at the top of the screen. Blocks until the user decides: call it off the UI
// thread.
SupportScreenshot SelectSupportScreenshot(size_t max_bytes, const std::string& hint);

// Closes a selection that is still open (for example when CrossDesk exits).
void CancelSupportScreenshotSelection();

}  // namespace crossdesk

#endif
