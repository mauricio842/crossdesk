/*
 * @Author: DI JUNKUN
 * @Date: 2026-09-04
 * Copyright (c) 2026 by DI JUNKUN, All Rights Reserved.
 */

#ifndef _GUI_APPLICATION_H_
#define _GUI_APPLICATION_H_

#include <atomic>
#include <chrono>
#include <functional>
#include <future>
#include <memory>
#include <optional>
#include <string>
#include <unordered_map>

#include <remote_action.h>

#include "application/signal_connection_indicator.h"
#include "rendering/video_geometry.h"
#include "runtime/cursor_state_provider.h"
#include "runtime/gui_runtime.h"
#ifdef _WIN32
#include "platform/windows/gui/support_screenshot.h"
#endif

namespace crossdesk {

class UpdateChecker;
namespace updater { class Controller; }

// Slint application shell. GuiRuntime remains the owner of transport, media,
// device, clipboard, transfer and settings behavior.
class GuiApplication final : private GuiRuntime {
public:
  explicit GuiApplication(std::unique_ptr<ConfigCenter> config = nullptr);
  ~GuiApplication();

  int Run(bool login_launch = false);
#ifdef _WIN32
  int RunUnattended(void* stop_event, void* heartbeat);
#endif

private:
  struct SlintUi;
  struct StreamView;
  StreamView* FindStreamView(const std::string& id);
  struct CursorDeliveryState {
    CursorState last_sent{};
    bool has_sent = false;
    bool feedback_pending = false;
    std::chrono::steady_clock::time_point last_sent_time{};
  };

  void InitializeLogger();
  bool InitializeSettings();
  void LoadHistoryWorkspace();
  bool InitializeSDL();
  void InitializeModules();
  void InitializeUi();
  void InitializeSystemTray();
  void PresentInitialMainWindow();
  void ShowMainWindow(const std::string& activation_token = {});
  bool MinimizeMainWindowToTray();
  void BindMainCallbacks(bool gallery_window = false);
  void BindTrustedDeviceCallbacks(bool gallery_window = false);
  void BindStreamCallbacks(StreamView& view);
  void Tick();
  void UpdateTickInterval();
#ifdef _WIN32
  void TickLocalHost();
  void PollHostPresence(uint64_t now);
  std::unique_ptr<ServiceQueryWorker> host_presence_worker_;
  uint64_t next_host_presence_query_ = 0;
  std::optional<bool> service_host_online_;
  bool service_host_in_other_session_ = false;
#endif
  void PollUpdateCheck();
  void ExportDiagnosticLogs();
  void PollDiagnosticExport();
  void ShareLocalCursorState();
  bool RequestPasswordChange(const std::string &password);
  void HandlePasswordChangeResult();
  void HandleCredentialRecovery();
  void SyncMainWindow();
  void ShowGalleryWindow();
  void CloseGalleryWindow();
  void SyncWindowGeometry(bool gallery_window);
  void ToggleGalleryFullscreen();
  void RestoreWindowGeometry(bool before_show = false,
                             bool gallery_window = false);
  void SyncGallery();
  void GalleryAction(const std::string& action, const std::string& value,
                     bool gallery_window = true);
  bool AddGalleryDevice(const std::string& id, const std::string& password,
                        const std::string& group, bool remember_password, bool direct = false);
  bool ImportGalleryRecent(const std::string& group);
  void DeviceGroupAction(const std::string& action, const std::string& value,
                         bool gallery_window);
  bool SaveDeviceGroups(const std::string& new_group, bool gallery_window);
  bool ToggleRecentFavorite(const std::string& id);
  bool RenameGroup(const std::string& old_name, const std::string& new_name,
                   bool gallery_window);
  bool DeleteGroup(const std::string& name);
  void ReleasePressedInput(bool preserve_local_ui = false);
  void ReleasePressedMouseButtons();
  void ReleaseControl(bool preserve_local_ui = false);
  void SyncAudioPlayback();
  void SaveGalleryWindowState();
  void SyncAnnouncements();
  void SyncConnectionDialog();
  // custom: attended access requests.
  void SyncAccessRequests();
  void RequestAccess();
  void RespondAccessRequest(bool accept);
  std::string AccessText(const char* key) const;
  std::optional<IncomingAccessRequest> active_access_request_;
  std::map<std::string, std::chrono::steady_clock::time_point> access_waiting_;
  std::map<std::string, std::string> access_notice_;
  // Requests not yet acknowledged by the server: next attempt and deadline.
  struct AccessAttempt {
    std::chrono::steady_clock::time_point next, deadline;
  };
  std::map<std::string, AccessAttempt> access_attempts_;
  // Sessions that already asked automatically (one time each).
  std::map<std::string, const void*> access_auto_sent_;
  // custom: technician sign-in (TechBench staff only). The server binds it to
  // this device's key, so the program stores nothing.
  void SyncOperator();
  void SendOperator(nlohmann::json message);
  void ShowOperatorSignIn(const std::string& status);
  bool operator_open_ = false;
  bool operator_signed_in_ = false;
  bool operator_code_step_ = false;
  bool operator_was_connected_ = false;
  int operator_status_attempts_ = 0;
  std::chrono::steady_clock::time_point operator_next_status_{};
  std::optional<std::chrono::steady_clock::time_point> operator_deadline_;
  std::string operator_name_, operator_status_;
  int64_t operator_expires_ = 0;
  std::string operator_retry_remote_;       // connect again after signing in
  std::weak_ptr<RemoteSession> operator_prompted_;  // already offered
  bool PromptOperator(const std::shared_ptr<RemoteSession>& session);
  // custom: support chat with the support team.
  struct SupportChatItem {
    int64_t id = 0;  // 0 while the server has not stored it yet
    bool from_support = false;
    std::string author, text, client_id;
    int64_t created_at = 0;
    bool has_image = false;
  };
  void BeginSupportScreenshot();
  void FinishSupportScreenshot();
  void ClearSupportScreenshot();
  std::string support_image_jpeg_;  // attached to the next message
  std::deque<std::string> support_upload_;  // screenshot parts still to send
  bool support_capturing_ = false;
  std::chrono::steady_clock::time_point support_capture_at_{};
#ifdef _WIN32
  std::future<SupportScreenshot> support_capture_task_;  // area selection
#endif
  void SyncSupportChat();
  void SendSupportMessage(const std::string& text, const std::string& name);
  bool SendSupportSignal(const std::string& message);
  bool SupportRelayActive() const;
  void LoadSupportChatState();
  void SaveSupportChatState();
  std::string SupportText(const char* key) const;
  std::vector<SupportChatItem> support_items_;
  std::optional<SupportChatItem> support_pending_;
  std::chrono::steady_clock::time_point support_pending_deadline_{};
  std::chrono::steady_clock::time_point support_next_history_{};
  int64_t support_last_seen_ = 0;
  int support_history_attempts_ = 0;
  bool support_state_loaded_ = false;
  bool support_history_received_ = false;
  bool support_was_connected_ = false;
  bool support_model_dirty_ = true;
  bool support_was_open_ = false;
  int support_language_ = -2;
  std::string support_name_;
  std::string support_company_;  // optional, remembered like the name
  std::string support_phone_;
  std::string support_status_;
  void SyncPlatformDialogs();
  void SyncStreamWindows();
  void InitializeStreamWindow(StreamView& view);
  void SyncStreamWindow(StreamView& view);
  void ShowStreamWindow(const std::shared_ptr<RemoteSession>& session);
#if defined(__APPLE__)
  void ShowWindowForDockReopen();
#endif
  void SyncStreamVideoFrame(StreamView& view, std::optional<double> timer_lateness_ms);
  void SyncSessionVideoStats();
  void ScheduleNextVideoFrame();
  void PresentPendingVideoFrame(std::optional<double> timer_lateness_ms = std::nullopt);
  // Posted from a decoder thread when a frame becomes presentable. Coalesces
  // multiple wakeups into one event-loop task so a busy UI cannot queue work
  // faster than it drains it.
  void RequestVideoPresent();
  void UpdateVideoFrameScheduler();
  void SyncStreamKeyboardFocus();
  bool RequestWindowFullscreen(StreamView& view);
  bool WindowFullscreenKeyDown();
  void SetStreamKeyboardFocus(StreamView& view, bool focused);
  bool AcceptStreamInput(StreamView& view);
  void SyncIncomingControllers();
  void SyncTrustedDevices();
  void SyncFileTransferNotifications();
  void SyncClipboardFileNotification();
  void OpenFileManager(const std::string& remote);
  std::string SessionDisplayName(const std::string& remote);
  void CancelFileTransfer(uint32_t file_id);
#if (defined(__linux__) && !defined(__OHOS__)) && !defined(__APPLE__)
  void SyncXWaylandWindowActivation();
#endif
  void UpdateLocalization();
  void ResetSettingsUi(bool gallery_window = false);
  void SyncMacosModifierSwapSetting();
  bool ValidateSelfHostedSettingsFromUi(bool gallery_window = false);
  bool SaveSettingsFromUi(bool gallery_window = false);
  bool PersistSettingsFromUi(bool gallery_window);
  void ApplySettingsFromConfig(bool reconnect);
#if _WIN32 && CROSSDESK_PORTABLE
  void CheckPortableWindowsService();
  void StartPortableWindowsServiceInstall();
  void JoinPortableWindowsServiceInstallThread();
#endif
  void ConnectFromUi(const std::string &remote_id);
  void DisconnectSession(const std::string &remote_id);
  void CloseDisconnectedSessions();
  void ResetPointerMotion();
  std::optional<VideoPoint> MapRemotePointer(RemoteSession& session, float x, float y);
  void SyncPointerShift(bool shift);
  void SendPointerInput(int button, int kind, float x, float y, bool shift);
  void SendScrollInput(float delta_x, float delta_y, float x, float y, bool shift);
  void SendKeyInput(const std::string &text, bool pressed, bool control,
                    bool alt, bool shift, bool meta);
  void Cleanup();

  void OpenFileDialog(const std::string& title,
                      std::function<void(std::string)> completion);
#if _WIN32
  void PollReceiveFolderDialog();
  void CancelReceiveFolderDialog();
#endif
  bool OpenUrl(const std::string &url);

  std::unique_ptr<SlintUi> ui_;
  std::unique_ptr<UpdateChecker> update_checker_;
#if CROSSDESK_HAS_UPDATER
  std::unique_ptr<updater::Controller> updater_;
#endif
  CursorStateProvider cursor_state_provider_;
  std::unordered_map<std::string, CursorDeliveryState>
      cursor_delivery_states_;
  uint32_t cursor_state_sequence_ = 0;
  std::chrono::steady_clock::time_point next_video_frame_time_{};
  std::chrono::steady_clock::time_point last_video_frame_gap_log_time_{};
  std::atomic<bool> video_present_queued_{false};
  std::atomic<bool> video_present_enabled_{false};
  SignalConnectionIndicator signal_connection_indicator_;
#if (defined(__linux__) && !defined(__OHOS__)) && !defined(__APPLE__)
  bool use_xwayland_gui_ = false;
  bool use_x11_custom_titlebar_ = false;
#endif
};

} // namespace crossdesk

#endif
