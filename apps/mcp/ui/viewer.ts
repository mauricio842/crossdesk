import type { App } from "@modelcontextprotocol/ext-apps";
import "./viewer.css";
import { AudioPlayer } from "./audio-player.js";
import { HumanInput } from "./human-input.js";
import { VideoPlayer, type FrameInfo } from "./video-player.js";
import { PreviewPlayer } from "./preview-player.js";

declare const CROSSDESK_APPS: boolean;
declare const CROSSDESK_LOGO: string;
type Data = Record<string, any>;
type Invoke = (name: string, args?: Data) => Promise<Data>;
const icons = {
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8m-4-4v4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
  volume: '<path d="m11 4-6 5H2v6h3l6 5V4Zm4 4a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mouse: '<rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 2v6"/>',
  pause: '<path d="M8 5v14m8-14v14"/>',
  power: '<path d="M12 2v10m6-7a9 9 0 1 1-12 0"/>',
  expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
};
const icon = (name: keyof typeof icons) => `<svg class="icon icon-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const root = document.querySelector<HTMLDivElement>("#app")!;
root.innerHTML = `
<header class="app-header">
  <div class="brand"><img class="brand-logo" src="${CROSSDESK_LOGO}" alt="" width="24" height="24"><h1>CrossDesk</h1><span class="brand-context">Agent session</span></div>
  <div class="header-right"><button id="details-toggle" class="quiet" aria-expanded="false" aria-controls="sidebar">${icon("info")}<span id="details-label">Session details</span></button><span class="connection" id="connection" role="status"><span id="connection-label">Waiting to connect</span></span></div>
</header>
<div id="error" role="alert" hidden></div>
<main>
  <button id="details-backdrop" class="details-backdrop" aria-label="Close session details" tabindex="-1" hidden></button>
  <aside id="sidebar" aria-labelledby="sidebar-title">
    <div class="sidebar-heading"><h2 id="sidebar-title">Authorize Agent connection</h2><button id="details-close" class="quiet icon-button" aria-label="Close session details">×</button></div>
    <div id="connect-form" role="form" aria-label="Connect to a remote computer">
      <p class="authorization-note">Choose a device and authorize it. The Agent then continues its task. You can watch the screen or pause control here.</p>
      <fieldset id="connection-fields">
        <label for="device">Device</label><select id="device"><option value="">Connect a new device</option></select>
        <div id="new-device">
          <label for="device-id">Device ID</label><input id="device-id" inputmode="numeric" autocomplete="off" placeholder="Enter the 9-digit device ID" maxlength="11">
        </div>
        <label for="password">Access password</label><div class="password-field"><input id="password" type="password" autocomplete="off" maxlength="256" placeholder="Enter the access password"><button type="button" id="password-toggle" aria-label="Show password" aria-pressed="false">Show</button></div>
        <label for="mode">Permission</label><select id="mode" aria-describedby="mode-description"><option value="observe">View only</option><option value="control">Let the Agent control</option></select>
        <p class="field-hint" id="mode-description">The Agent can see the screen but cannot use the mouse or keyboard.</p>
        <details class="preferences"><summary>Save and authorize</summary>
          <div id="new-device-label"><label for="label">Device name <span class="optional">optional</span></label><input id="label" placeholder="For example: Reception PC" maxlength="80"></div>
          <div class="checks">
            <label><input id="save" type="checkbox"><span>Save device</span></label>
            <label><input id="remember" type="checkbox" disabled><span>Remember password<small>Stored in this computer’s credential store</small></span></label>
            <label><input id="remember-unlock" type="checkbox" disabled><span>Save the lock screen password and allow automatic unlock<small>Stored separately in this computer’s credential store</small></span></label>
            <label><input id="authorize" type="checkbox" disabled><span>Allow automatic connection next time<small>With the same permission</small></span></label>
          </div>
          <div id="saved-unlock-field" hidden><label for="saved-unlock-password">Lock screen password</label><input id="saved-unlock-password" type="password" autocomplete="off" maxlength="256"></div>
        </details>
        <details id="advanced"><summary>Advanced settings</summary>
          <label for="server">Server</label><input id="server" value="api.techbench.net" autocomplete="off">
          <div class="row"><div><label for="port">Port</label><input id="port" type="number" min="1" max="65535" value="9099"></div><div><label for="display">Display index</label><input id="display" type="number" min="0" max="63" value="0"></div></div>
        </details>
      </fieldset>
      <button id="connect" type="button" class="primary" disabled><span id="connect-label">Authorize and connect</span>${icon("arrow")}</button>
      <p class="privacy">The password is never sent to the Agent chat.</p>
      <p class="privacy"><button type="button" id="operator-open" class="quiet">Technician sign-in</button></p>
    </div>
    <div id="session-card" hidden>
      <div class="device-card"><div class="device-icon">${icon("monitor")}</div><div class="device-identity"><strong id="session-device">Remote computer</strong><span id="session-platform">Connected</span></div></div>
      <dl class="session-details"><div id="session-device-id-row" hidden><dt>Device ID</dt><dd id="session-device-id"></dd></div><div><dt>Permission</dt><dd id="session-access"></dd></div><div><dt>Display</dt><dd id="session-display"></dd></div><div><dt>Agent status</dt><dd id="session-agent"></dd></div><div><dt>Lock screen password</dt><dd id="session-unlock-credential"></dd></div><div id="session-unlock-row" hidden><dt>Unlock status</dt><dd class="session-unlock-details"><span id="session-unlock-state"></span></dd></div></dl>
      <label class="check"><input id="recovery" type="checkbox"><span>Reconnect automatically</span></label>
      <p class="session-note">Closing this page does not disconnect.</p>
    </div>
  </aside>
  <section class="workspace" aria-label="Remote screen and session controls">
    <div class="viewer-card">
      <div class="viewer-toolbar">
        <div class="viewer-title"><h2 id="device-name">Remote screen</h2><span id="agent-state" role="status">Waiting for authorization</span></div>
        <div class="viewer-controls">
          <div id="display-picker" class="display-picker" role="group" aria-label="Remote displays" hidden></div>
          <button id="return-agent" class="soft" hidden>${icon("arrow")}<span>Return to Agent</span></button>
          <button id="pause" title="Pause Agent control" hidden disabled>${icon("pause")}<span id="pause-label">Pause Agent</span></button>
          <button id="more-toggle" class="quiet icon-button" aria-label="Session options" title="Session options" aria-expanded="false" aria-controls="session-menu" aria-haspopup="dialog">${icon("more")}</button>
        </div>
      </div>
      <div id="attention" class="attention" role="status" hidden><span>Agent is waiting for an unlock</span><button id="unlock-open" type="button" hidden>Enter password</button></div>
      <div class="screen" id="screen">
        <canvas id="frame" role="img" aria-label="Live remote desktop" hidden></canvas>
        <canvas id="agent-cursor" aria-hidden="true"></canvas>
        <textarea id="remote-input" aria-label="Remote keyboard input" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
        <div class="control-halo" aria-hidden="true"></div>
        <div id="empty"><div class="empty-icon">${icon("monitor")}</div><h3 id="empty-title">No device connected</h3><p id="empty-description">Choose a device and enter the access password.</p></div>
        <div class="stale" id="stale" role="status" hidden>Screen not updated</div>
      </div>
      <div class="telemetry"><span id="video-state">Not connected</span><div class="stream-metrics"><span id="resolution">—</span><span id="fps">—</span></div><span id="session-info">Waiting for a device</span></div>
    </div>
    <div class="video-options"><button id="video-retry" hidden>Reload screen</button><button id="video-browser" hidden>Watch in browser</button></div>
    <p id="panel-status" class="panel-status" role="status" hidden></p>
  </section>
</main>
<div id="session-menu" class="session-menu" role="dialog" aria-label="Session options" hidden>
  <p class="menu-caption">View and manual control</p>
  <button id="focus-view" class="quiet" aria-label="Enlarge screen" aria-pressed="false" disabled>${icon("expand")}<span id="focus-label">Enlarge screen</span></button>
  <button id="take-over" class="quiet" disabled>${icon("mouse")}<span id="take-over-label">Take control</span></button>
  <div class="menu-audio"><button id="audio-play" class="quiet" aria-label="Play sound" aria-pressed="false" disabled>${icon("volume")}<span id="audio-label">Play sound</span></button><label class="audio-volume"><span>Volume</span><input id="audio-volume" type="range" min="0" max="1" step="0.05" value="1" disabled></label></div>
  <button id="disconnect" class="quiet danger" disabled>${icon("power")}<span>Disconnect</span></button>
  <p class="menu-note">Disconnecting ends the remote session.</p>
</div>
<dialog id="unlock-dialog" class="unlock-dialog" aria-labelledby="unlock-title" aria-describedby="unlock-status">
  <div class="unlock-dialog-header"><h2 id="unlock-title">Unlock the remote computer</h2><button id="unlock-close" type="button" aria-label="Close unlock dialog">×</button></div>
  <p id="unlock-status" role="status"></p>
  <form id="unlock-form">
    <label for="unlock-password">Lock screen password</label><input id="unlock-password" type="password" autocomplete="off" maxlength="256" required autofocus>
    <div class="checks"><label><input id="unlock-remember" type="checkbox"><span>Save the password and allow automatic unlock<small>Stored separately in this computer’s credential store</small></span></label></div>
    <div class="unlock-buttons"><button id="unlock-submit" class="primary" type="submit">Unlock</button><button id="unlock-cancel" type="button">Cancel unlock</button></div>
  </form>
</dialog>
<dialog id="operator-dialog" class="unlock-dialog" aria-labelledby="operator-title" aria-describedby="operator-note">
  <div class="unlock-dialog-header"><h2 id="operator-title">Technician sign-in</h2><button id="operator-close" type="button" aria-label="Close sign-in dialog">×</button></div>
  <p id="operator-note"></p>
  <form id="operator-form">
    <div id="operator-password-step">
      <label for="operator-username">Dashboard username</label><input id="operator-username" autocomplete="off" maxlength="128" spellcheck="false">
      <label for="operator-password">Dashboard password</label><input id="operator-password" type="password" autocomplete="off" maxlength="256">
      <label for="operator-devices">Device IDs Claude may control</label><input id="operator-devices" autocomplete="off" placeholder="For example: 123456789, 987654321">
    </div>
    <div id="operator-code-step" hidden><label for="operator-code">Code from your authenticator app</label><input id="operator-code" autocomplete="off" maxlength="64"></div>
    <p id="operator-message" role="status"></p>
    <div class="unlock-buttons"><button id="operator-submit" class="primary" type="submit">Sign in</button><button id="operator-sign-out" type="button" hidden>Sign out</button></div>
  </form>
</dialog>
<div id="unlock-toast" class="unlock-toast" role="status" hidden><div><strong id="unlock-toast-title"></strong><p id="unlock-toast-message"></p></div><button id="unlock-toast-close" type="button" aria-label="Close unlock message">×</button></div>`;
const element = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const input = (id: string) => element<HTMLInputElement>(id);
const select = (id: string) => element<HTMLSelectElement>(id);
let invoke: Invoke;
let app: App | undefined;
let context: Data | undefined;
let status: Data = {};
let savedDevices: Data[] = [];
let controlBusy = false;
let displayBusy = false, displayKey = "";
let unlockBusy = false;
let unlockRequestId: string | undefined;
let unlockSessionId: string | undefined;
let unlockState: string | undefined;
let unlockError = "";
let unlockToastTimer: ReturnType<typeof setTimeout> | undefined;
let disconnectedByUser = false;
let frameSize = "", frameRate = "";
let player: VideoPlayer | PreviewPlayer | undefined;
let usePreview = false;
let videoStarting = false, videoFailed = false, videoEpoch = 0;
let videoSession: string | undefined;
let videoGeneration: number | undefined;
let imageAt = 0;
let busy = false,
  polling = false,
  started = false;
const audioPlayer = new AudioPlayer();
const humanInput = new HumanInput(element("screen"), element<HTMLTextAreaElement>("remote-input"),
  (args) => invoke("input", args), showError);
function ownsInput() { return status.control_owner === "human" && status.human_view === context?.view_id; }
const messages: Record<string, string> = {
  BUSY: "The Agent is using the displays right now. Try again in a moment.",
  DISPLAY_UNAVAILABLE: "That display is no longer available.",
  AUDIO_INVALID: "The remote audio format is invalid.",
  AUDIO_UNAVAILABLE: "No remote sound yet. Check the remote audio permission.",
  HUMAN_CONTROL_ACTIVE: "A person is controlling the remote device. Return control to the Agent first.",
  STALE_OBSERVATION: "The screen changed. Wait for the new screen, then continue.",
  STALE_CONTROL: "Control was handed over.",
  INPUT_QUEUE_FULL: "Input was too fast, so the keys were released. Try again in a moment.",
  NATIVE_INPUT_UNSUPPORTED: "Update the CLI to enable manual control.",
  VIDEO_UNSUPPORTED: "This browser does not support the video format. Use a browser with WebCodecs.",
  VIDEO_UNAVAILABLE: "The video channel is unavailable. Reload the screen, or watch it in the browser.",
  VIDEO_POLICY_BLOCKED: "A security policy blocked the live video.",
  VIDEO_INVALID: "The video format changed. Reload the screen.",
  VIDEO_LIMIT: "Too many viewing panels. Close another panel.",
  AUTH_FAILED: "Wrong access password. Enter it again.",
  AUTH_REQUIRED: "Enter the access password, or set it with the local setup command.",
  CONNECTION_FAILED: "Connection failed. Check that the device is online and the server settings.",
  CONNECTION_TIMEOUT: "Timed out waiting for the remote screen. Check the remote device and try again.",
  CONNECTION_LOST: "The remote connection was lost. Check the remote device and reconnect.",
  signaling_timeout: "Timed out connecting to the server. Check your network, proxy and the server.",
  signaling_disconnected: "The server connection was lost. Check your network, proxy and the server.",
  signaling_login_failed: "Could not sign in to the server. Check the server settings.",
  tls_certificate_error: "The server certificate is not trusted. Check the certificate and this computer’s clock.",
  cli_identity_not_supported: "The server does not support CLI identities. Update the server.",
  join_request_failed: "Could not send the connection request. Check the server connection.",
  incorrect_password: "Wrong access password. Enter it again.",
  OPERATOR_SIGN_IN_REQUIRED: "A technician must sign in first. Use “Technician sign-in” in the browser panel.",
  OPERATOR_DEVICE_NOT_ALLOWED: "This sign-in does not include that device. Add it in the dashboard (Administrators → Remote control sign-in) or sign in again.",
  OPERATOR_SERVER_UNAVAILABLE: "The server did not answer. Check your network and try again.",
  device_not_found: "The device ID is invalid or expired. Check the device ID.",
  device_offline_or_unavailable: "The remote device is unavailable. Check that it is online.",
  connection_timeout: "Timed out waiting for the remote device. Check the device and the network.",
  connection_failed: "Could not connect to the remote device. Check both networks and the relay server.",
  connection_lost: "The remote connection was lost. Check both networks.",
  remote_disconnected: "The remote device disconnected.",
  display_not_available: "The selected display is not available. Check the display index.",
  media_initialization_failed: "Could not start the media components on this computer.",
  control_event_overflow: "Too many connection events. Reconnect in a moment.",
  SESSION_REPLACED: "The connection was restored. Use the updated session.",
  SESSION_LIMIT: "There are already eight active connections. Disconnect one first.",
  DEVICE_BUSY: "This device already has an active connection.",
  CREDENTIAL_STORE_UNAVAILABLE: "The system credential store is unavailable. The password was not saved.",
  CREDENTIAL_ROLLBACK_FAILED: "Saving was interrupted. Set the password again with the local setup command.",
  PAIRING_REQUIRED:
    "Run the setup --open-panel command from the Agent tool result in a terminal, then open the panel.",
  PANEL_UNAUTHORIZED: "The panel authorization expired. Open it again.",
  VIEW_UNAUTHORIZED: "This panel expired. Use the newest panel.",
  CONTROL_DENIED: "This session has no control permission, or a person paused it.",
  UNLOCK_PENDING: "Finish or cancel the current unlock request first.",
  UNLOCK_CREDENTIAL_REQUIRED: "Enter the lock screen password.",
  UNLOCK_EXPIRED: "The unlock request expired. Ask the Agent to check the lock screen and try again.",
  UNLOCK_NOT_CONFIRMED: "The unlock is not confirmed yet. Check the remote screen.",
  NATIVE_UNLOCK_UNSUPPORTED: "Update the CLI to enable unlocking.",
  SAVE_DEVICE_REQUIRED: "Save the device before saving the lock screen password.",
  SAVE_UNLOCK_REQUIRED: "Select the option to save the lock screen password.",
  NATIVE_PACKAGE_MISSING:
    "The CLI for this platform is missing. Reinstall the package.",
  INVALID_ARGUMENT: "Check the device ID, server and other fields.",
  DEVICE_ALIAS_CONFLICT: "Another device already uses this name. Choose a different one.",
};
function text(id: string, value: string) {
  if (element(id).textContent !== value) element(id).textContent = value;
}
// custom: technician sign-in. It lives in the local browser panel only, so the
// password and the code never pass through the Agent's program.
let operatorStep = "password", operatorBusy = false;
const operatorMessages: Record<string, string> = {
  failed: "Wrong username or password.",
  invalid_code: "Wrong code. Try again.",
  expired: "The sign-in expired. Enter your password again.",
  setup_required: "Set up two-step sign-in in the dashboard first.",
  signed_out: "Signed out.",
  signed_out_locally: "Signed out on this computer, but the server did not answer. Revoke it in the dashboard too.",
};
function renderOperator(result: Data, message = "") {
  const signedIn = result.signed_in === true;
  operatorStep = result.step ?? "password";
  element("operator-password-step").hidden = signedIn || operatorStep !== "password";
  element("operator-code-step").hidden = signedIn || operatorStep !== "code";
  element("operator-submit").hidden = signedIn;
  element("operator-sign-out").hidden = !signedIn;
  text("operator-submit", operatorStep === "code" ? "Verify" : "Sign in");
  text("operator-note", signedIn
    ? `Signed in as ${result.username} until ${new Date(result.expires_at * 1000).toLocaleDateString("en-US")}. Claude can only start connections to the devices you chose.`
    : "For TechBench staff. Claude gets its own permission for 90 days, only for the devices listed here. You can revoke it in the dashboard.");
  text("operator-message", message || (result.status === "blocked"
    ? `Too many attempts. Try again in ${result.minutes} min.`
    : result.status ? operatorMessages[result.status] ?? "Could not sign in. Try again." : ""));
  text("operator-open", signedIn ? `Technician: ${result.username}` : "Technician sign-in");
}
async function operatorRun(name: string, args: Data = {}) {
  if (operatorBusy) return;
  operatorBusy = true;
  for (const id of ["operator-submit", "operator-sign-out"]) element<HTMLButtonElement>(id).disabled = true;
  try { renderOperator(await invoke(name, args)); }
  catch (error) {
    const code = error instanceof Error ? error.message : "";
    renderOperator({ signed_in: name === "operator_sign_out", step: "password", ...(name === "operator_sign_out" ? operatorSaved : {}) },
      messages[code] ?? "Could not complete the sign-in. Try again.");
  } finally {
    input("operator-password").value = input("operator-code").value = "";
    operatorBusy = false;
    for (const id of ["operator-submit", "operator-sign-out"]) element<HTMLButtonElement>(id).disabled = false;
  }
}
let operatorSaved: Data = {};
const operatorServer = () => ({ server: input("server").value, port: Number(input("port").value) });
async function operatorRefresh() {
  if (CROSSDESK_APPS) return;
  operatorSaved = await invoke("operator_status", operatorServer());
  renderOperator(operatorSaved);
}
element("operator-open").onclick = async () => {
  const ids = new Set(savedDevices.map((d) => String(d.device_id)));
  const typed = input("device-id").value.replace(/\s/g, "");
  if (/^\d{9}$/.test(typed)) ids.add(typed);
  if (!input("operator-devices").value) input("operator-devices").value = [...ids].join(", ");
  try { await operatorRefresh(); } catch (error) { renderOperator({}, messages[error instanceof Error ? error.message : ""] ?? ""); }
  element<HTMLDialogElement>("operator-dialog").showModal();
};
element("operator-close").onclick = () => element<HTMLDialogElement>("operator-dialog").close();
element<HTMLDialogElement>("operator-dialog").onclose = () => {
  input("operator-password").value = input("operator-code").value = "";
};
element("operator-sign-out").onclick = () => { void operatorRun("operator_sign_out", operatorServer()); };
element<HTMLFormElement>("operator-form").onsubmit = (event) => {
  event.preventDefault();
  if (operatorStep === "code") {
    const code = input("operator-code").value.trim();
    if (code) void operatorRun("operator_verify", { code });
    return;
  }
  const device_ids = [...new Set(input("operator-devices").value.split(/[^0-9]+/).filter(Boolean))];
  if (!device_ids.length || device_ids.some((id) => id.length !== 9)) {
    text("operator-message", "Enter at least one 9-digit device ID, separated by commas.");
    return;
  }
  const username = input("operator-username").value.trim(), password = input("operator-password").value;
  if (!username || !password) { text("operator-message", "Enter your username and password."); return; }
  void operatorRun("operator_sign_in", { ...operatorServer(), username, password, device_ids });
};
if (CROSSDESK_APPS) element("operator-open").hidden = true;
function platformName(platform?: string) {
  return ({ macos: "macOS", windows: "Windows", linux: "Linux", android: "Android", ios: "iOS" } as Record<string, string>)[platform ?? ""] ?? "Remote computer";
}
function resetMetrics() {
  humanInput.setFrame(undefined);
  imageAt = 0;
  frameSize = frameRate = "";
  text("resolution", "—");
  text("fps", "—");
  element<HTMLButtonElement>("focus-view").disabled = true;
}
function setFocus(focused: boolean) {
  root.classList.toggle("focus-mode", focused);
  const button = element<HTMLButtonElement>("focus-view");
  const label = focused ? "Restore layout" : "Enlarge screen";
  text("focus-label", label);
  if (focused) setDetails(false);
  button.setAttribute("aria-pressed", String(focused));
  button.setAttribute("aria-label", label);
  button.title = label;
}
function setDetails(open: boolean) {
  const restoreFocus = !open && root.classList.contains("details-open") &&
    element("sidebar").contains(document.activeElement);
  root.classList.toggle("details-open", open);
  element("details-backdrop").hidden = !open;
  element("details-toggle").setAttribute("aria-expanded", String(open));
  text("details-label", open ? "Hide details" : "Session details");
  if (open) { setSessionMenu(false, false); element("details-close").focus(); }
  else if (restoreFocus && !root.classList.contains("focus-mode")) element("details-toggle").focus();
}
function positionSessionMenu() {
  const menu = element("session-menu");
  const rect = element("more-toggle").getBoundingClientRect();
  menu.style.top = `${Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - menu.offsetHeight - 8))}px`;
  menu.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`;
}
function setSessionMenu(open: boolean, restoreFocus = true) {
  const menu = element("session-menu");
  const hadFocus = menu.contains(document.activeElement);
  menu.hidden = !open;
  element("more-toggle").setAttribute("aria-expanded", String(open));
  if (open) {
    setDetails(false);
    positionSessionMenu();
    menu.querySelector<HTMLButtonElement>("button:not(:disabled):not([hidden])")?.focus();
  } else if (restoreFocus && hadFocus) element("more-toggle").focus();
}
element("details-toggle").onclick = () => setDetails(!root.classList.contains("details-open"));
element("details-close").onclick = element("details-backdrop").onclick = () => setDetails(false);
element("more-toggle").onclick = () => setSessionMenu(element("session-menu").hidden);
element("focus-view").onclick = () => {
  setSessionMenu(false);
  setFocus(!root.classList.contains("focus-mode"));
};
document.addEventListener("pointerdown", (event) => {
  if (!element("session-menu").hidden && event.target instanceof Node &&
      !element("session-menu").contains(event.target) && !element("more-toggle").contains(event.target))
    setSessionMenu(false, false);
});
document.addEventListener("focusin", (event) => {
  if (!element("session-menu").hidden && event.target instanceof Node &&
      !element("session-menu").contains(event.target) && !element("more-toggle").contains(event.target))
    setSessionMenu(false, false);
});
window.addEventListener("resize", () => { if (!element("session-menu").hidden) positionSessionMenu(); });
window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || element<HTMLDialogElement>("unlock-dialog").open) return;
  if (!element("session-menu").hidden) { event.preventDefault(); setSessionMenu(false); }
  else if (root.classList.contains("details-open")) { event.preventDefault(); setDetails(false); }
  else if (!ownsInput() && root.classList.contains("focus-mode")) setFocus(false);
});
function hidePassword() {
  input("password").type = "password";
  text("password-toggle", "Show");
  element("password-toggle").setAttribute("aria-label", "Show password");
  element("password-toggle").setAttribute("aria-pressed", "false");
}
element("password-toggle").onclick = () => {
  if (input("password").type === "text") return hidePassword();
  input("password").type = "text";
  text("password-toggle", "Hide");
  element("password-toggle").setAttribute("aria-label", "Hide password");
  element("password-toggle").setAttribute("aria-pressed", "true");
};
select("mode").onchange = () => {
  text("mode-description", select("mode").value === "control"
    ? "The Agent can use the mouse and keyboard. You can pause it at any time."
    : "The Agent can see the screen but cannot use the mouse or keyboard.");
};
function showError(error: unknown) {
  const code = error instanceof Error ? error.message : "INTERNAL_ERROR";
  element("error").textContent =
    messages[code] ??
    `Action not completed (${/^[A-Z_]+$/.test(code) ? code : "CONNECTION_ERROR"})`;
  element("error").hidden = false;
}
function check(result: Data): Data {
  if (result.error) {
    const error = typeof result.error === "string"
      ? { code: "CONNECTION_FAILED", reason: result.error } : result.error;
    throw new Error(Object.hasOwn(messages, error.reason)
      ? error.reason : error.code ?? "INTERNAL_ERROR");
  }
  return result;
}
async function devices() {
  const result = await invoke("devices");
  if (!started && result.defaults) {
    input("server").value = result.defaults.server;
    input("port").value = String(result.defaults.port);
  }
  const chosen = select("device").value || context?.device_alias || "";
  select("device").replaceChildren(new Option("Connect a new device", ""));
  savedDevices = result.devices ?? [];
  for (const d of savedDevices)
    select("device").add(
      new Option(`${d.device_alias} · ${d.device_id}`, d.device_alias),
    );
  select("device").value = [...select("device").options].some(
    (o) => o.value === chosen,
  )
    ? chosen
    : "";
  deviceChanged();
}
function deviceChanged() {
  const saved = !!select("device").value;
  element("new-device").hidden = saved;
  element("new-device-label").hidden = saved;
  input("server").disabled = input("port").disabled = saved;
  input("password").placeholder = saved
    ? "Leave empty to use the saved password"
    : "Enter the access password";
}
select("device").onchange = deviceChanged;
input("save").onchange = () => {
  for (const name of ["remember", "remember-unlock", "authorize"]) {
    input(name).disabled = !input("save").checked;
    if (!input("save").checked) input(name).checked = false;
  }
  savedUnlockChanged();
};
function savedUnlockChanged() {
  element("saved-unlock-field").hidden = !input("remember-unlock").checked;
  if (!input("remember-unlock").checked) input("saved-unlock-password").value = "";
}
input("remember-unlock").onchange = savedUnlockChanged;
function hideUnlockToast() {
  clearTimeout(unlockToastTimer);
  unlockToastTimer = undefined;
  element("unlock-toast").hidden = true;
}
function openUnlockDialog() {
  const dialog = element<HTMLDialogElement>("unlock-dialog");
  if (status.unlock?.state !== "awaiting_password" || dialog.open) return;
  hideUnlockToast();
  dialog.showModal();
}
element("unlock-open").onclick = openUnlockDialog;
element("unlock-close").onclick = () => element<HTMLDialogElement>("unlock-dialog").close();
element<HTMLDialogElement>("unlock-dialog").onclose = () => {
  if (element<HTMLDialogElement>("unlock-dialog").open) return;
  input("unlock-password").value = "";
  input("unlock-remember").checked = false;
};
element("unlock-toast-close").onclick = hideUnlockToast;
function renderUnlock(s: Data) {
  const request = s.unlock;
  const pending = request?.state === "awaiting_password";
  const visible = !!request && ["ready", "waiting_frame"].includes(s.state);
  const sessionChanged = s.session_id !== unlockSessionId;
  const changed = sessionChanged || request?.request_id !== unlockRequestId;
  const stateChanged = changed || request?.state !== unlockState;
  const finished = ["submitted", "verified", "cancelled", "failed"].includes(request?.state);
  const dialog = element<HTMLDialogElement>("unlock-dialog");
  if (changed || !pending || !visible) {
    input("unlock-password").value = "";
    input("unlock-remember").checked = false;
  }
  if (changed || finished) unlockError = "";
  if (changed || !visible) hideUnlockToast();
  if (dialog.open && (changed || !visible || finished)) dialog.close();
  unlockRequestId = request?.request_id;
  unlockSessionId = s.session_id;
  unlockState = request?.state;
  const device = savedDevices.find((d) => d.device_alias === s.device_alias);
  if (request?.credential_saved && device) device.unlock_credential_provider = "keyring";
  const provider = request?.credential_saved ? "keyring" : device?.unlock_credential_provider;
  text("session-unlock-credential", provider === "keyring" ? "Saved · automatic unlock"
    : provider === "environment" ? "Environment variable · automatic unlock" : "Not set");
  element("session-unlock-row").hidden = !visible;
  const states: Record<string, string> = {
    preparing: "Preparing", awaiting_password: "Waiting for password", submitting: "Submitting",
    submitted: "Submitted", verifying: "Checking", verified: "Unlocked", cancelled: "Cancelled", failed: "Failed",
  };
  text("session-unlock-state", states[request?.state] ?? "—");
  element("session-unlock-state").dataset.state = request?.state ?? "";
  element("unlock-open").hidden = !visible || !pending;
  element("attention").hidden = !visible || !pending;
  element<HTMLButtonElement>("unlock-open").disabled = unlockBusy;
  element("unlock-form").hidden = !pending;
  input("unlock-password").disabled = unlockBusy;
  input("unlock-remember").disabled = unlockBusy || !device;
  element<HTMLButtonElement>("unlock-submit").disabled = unlockBusy;
  element<HTMLButtonElement>("unlock-cancel").disabled = unlockBusy;
  text("unlock-status", unlockError || (unlockBusy || request?.state === "submitting"
    ? "Submitting the unlock, please wait." : "Make sure the remote password box is selected, then enter the lock screen password."));
  if (visible && pending && stateChanged) openUnlockDialog();
  if (visible && finished) {
    text("unlock-toast-title", request.state === "verified" ? "System unlocked" : request.state === "submitted" ? "Unlock request sent"
      : request.state === "cancelled" ? "Unlock cancelled" : "Unlock not completed");
    let message = ["submitted", "verified"].includes(request.state) ? "The Agent will check the screen and continue." : "";
    if (request.credential_saved) message = "Lock screen password saved. The Agent will check the screen and continue.";
    if (request.error) message = messages[request.error.code] ?? "Check the remote screen before unlocking again.";
    if (request.persistence_error) message = request.persistence_error === "UNLOCK_NOT_CONFIRMED"
      ? "The lock screen password is saved only after the unlock is confirmed. Check the remote screen." : "Could not save the password. Set it again with the local setup command.";
    text("unlock-toast-message", message);
    element("unlock-toast-message").hidden = !message;
    element("unlock-toast").dataset.state = request.state;
    if (stateChanged && !sessionChanged) {
      element("unlock-toast").hidden = false;
      clearTimeout(unlockToastTimer);
      unlockToastTimer = setTimeout(hideUnlockToast, 6000);
    }
  }
}
element<HTMLFormElement>("unlock-form").onsubmit = async (event) => {
  event.preventDefault();
  if (unlockBusy || !unlockRequestId) return;
  const args: Data = { request_id: unlockRequestId, password: input("unlock-password").value,
    remember_password: input("unlock-remember").checked };
  input("unlock-password").value = "";
  unlockError = "";
  unlockBusy = true;
  renderUnlock(status);
  try {
    const result = await invoke("unlock", args);
    renderStatus({ ...status, unlock: result.unlock });
    await devices();
  } catch (error) {
    unlockError = messages[error instanceof Error ? error.message : ""] ?? "Could not submit the unlock request. Check the connection.";
  }
  finally { args.password = undefined; unlockBusy = false; renderUnlock(status); }
};
element("unlock-cancel").onclick = async () => {
  if (!unlockRequestId || unlockBusy) return;
  input("unlock-password").value = "";
  try {
    const result = await invoke("unlock", { request_id: unlockRequestId, cancel: true });
    renderStatus({ ...status, unlock: result.unlock });
  } catch (error) {
    unlockError = messages[error instanceof Error ? error.message : ""] ?? "Could not submit the cancellation. Check the connection.";
    renderUnlock(status);
  }
};
// custom: one button per remote display; hidden when there is only one.
function renderDisplays(s: Data, connected: boolean) {
  const picker = element("display-picker");
  const displays: Data[] = connected && Array.isArray(s.displays) ? s.displays : [];
  picker.hidden = displays.length < 2;
  const key = picker.hidden ? "" : JSON.stringify([s.session_id, displays]);
  if (key !== displayKey) {
    displayKey = key;
    picker.replaceChildren(...(key ? displays : []).map((display) => {
      const button = document.createElement("button");
      const number = Number(display.index) + 1;
      const size = `${display.right - display.left} × ${display.bottom - display.top}`;
      button.type = "button";
      button.dataset.index = String(display.index);
      button.innerHTML = icon("monitor");
      button.append(String(number));
      button.title = `Display ${number} (${size})`;
      button.setAttribute("aria-label", `Show display ${number}`);
      button.onclick = () => void switchDisplay(Number(display.index));
      return button;
    }));
  }
  // Another panel's manual control must not lose its screen.
  const blocked = s.state !== "ready" || displayBusy || controlBusy ||
    (s.control_owner === "human" && !ownsInput());
  for (const button of picker.querySelectorAll<HTMLButtonElement>("button")) {
    const selected = Number(button.dataset.index) === (s.display ?? 0);
    button.classList.toggle("soft", selected);
    button.setAttribute("aria-pressed", String(selected));
    button.disabled = blocked && !selected;
  }
}
async function switchDisplay(index: number) {
  if (displayBusy || controlBusy || index === (status.display ?? 0)) return;
  displayBusy = true;
  renderStatus(status);
  try {
    await invoke("display", { display_index: index });
    element("error").hidden = true;
    resetMetrics();
    // Reopen the video at once instead of waiting for the next poll.
    await closePreview();
    // The new display is not ready until its first frame arrives. Waiting for
    // the regular one second poll would add up to a second to every switch.
    const deadline = Date.now() + 3000;
    for (;;) {
      renderStatus(await invoke("status"));
      if (status.state !== "waiting_frame" || document.hidden || Date.now() >= deadline) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (status.state === "ready") await startPreview();
  } catch (error) { showError(error); }
  finally { displayBusy = false; renderStatus(status); }
}
function renderStatus(s: Data) {
  const connected = s.state === "ready" || s.state === "waiting_frame";
  const hasSession = connected || s.state === "reconnecting";
  const lost = ["closed", "failed"].includes(s.state);
  if (lost && !disconnectedByUser && ["ready", "waiting_frame"].includes(status.state)) showError(new Error("CONNECTION_LOST"));
  const changedSession = s.session_id !== status.session_id;
  status = s;
  element<HTMLButtonElement>("audio-play").disabled = !connected || usePreview;
  input("audio-volume").disabled = !connected || usePreview;
  const audioLabel = audioPlayer.enabled ? "Mute" : "Play sound";
  text("audio-label", audioLabel);
  element("audio-play").setAttribute("aria-label", audioLabel);
  element("audio-play").setAttribute("aria-pressed", String(audioPlayer.enabled));
  element("audio-play").title = audioLabel;
  if (!connected || changedSession) audioPlayer.flush();
  humanInput.update(connected && ownsInput() ? s.human_input_epoch : undefined);
  text("take-over-label", ownsInput() ? "Return to Agent" : "Take control");
  element("take-over").setAttribute("aria-pressed", String(ownsInput()));
  element<HTMLButtonElement>("take-over").disabled = !connected || !s.control_allowed ||
    s.viewer_input_protocol !== "events/1" || controlBusy || (!imageAt && !ownsInput());
  element("take-over").hidden = !s.control_allowed || ownsInput();
  element("return-agent").hidden = !connected || !ownsInput();
  element<HTMLButtonElement>("return-agent").disabled = element<HTMLButtonElement>("take-over").disabled;
  renderUnlock(s);
  renderDisplays(s, connected);
  const connecting = busy || s.state === "waiting_frame" || s.state === "reconnecting";
  root.dataset.session = String(hasSession);
  root.dataset.connected = String(connected);
  root.dataset.connecting = String(connecting);
  root.dataset.controlling = String(connected && s.control === true && s.control_allowed === true && !s.human_paused);
  element("connection").dataset.state = connected ? "online" : connecting ? "connecting" : lost && !disconnectedByUser ? "offline" : "idle";
  text("connection-label", connected ? "Connected" : connecting ? "Connecting" : lost ? "Not connected" : "Waiting to connect");
  element("connect-form").hidden = connected || s.state === "reconnecting";
  element("session-card").hidden = !connected && s.state !== "reconnecting";
  text("sidebar-title", hasSession ? "Session details" : "Authorize Agent connection");
  text("device-name", hasSession ? s.device_alias || "Remote computer" : "Remote screen");
  if (!hasSession || changedSession) { setDetails(false); setSessionMenu(false, false); }
  // Native control state describes permissions/ownership, not task execution.
  const agentState = s.state === "reconnecting" ? "recovering" : !connected ? "idle"
    : s.control_owner === "human" ? "human" : s.human_paused ? "paused"
    : s.unlock?.state === "awaiting_password" ? "unlock"
    : !s.control_allowed ? "observe" : s.control ? "enabled" : "idle";
  const agentLabel = s.state === "reconnecting" ? "Reconnecting" : !connected ? "Waiting for authorization"
    : agentState === "human" ? ownsInput() ? "Manual control · Agent released control" : "Another panel has manual control"
    : agentState === "paused" ? "Agent control paused" : agentState === "unlock" ? "Agent is waiting for an unlock"
    : agentState === "observe" ? "Agent view only" : agentState === "enabled" ? "Agent control enabled" : "Agent control not enabled";
  text("agent-state", agentLabel);
  element("agent-state").dataset.state = agentState;
  const platform = platformName(s.platform);
  text("session-info", connected ? `${platform} · Display ${(s.display ?? 0) + 1}` : "Waiting for a device");
  text("session-device", s.device_alias || "Remote computer");
  text("session-platform", platform);
  const device = savedDevices.find((d) => d.device_alias === s.device_alias);
  element("session-device-id-row").hidden = !device;
  text("session-device-id", device ? String(device.device_id).replace(/(\d{3})(?=\d)/g, "$1 ") : "");
  text("session-access", s.control_allowed ? "View and control" : "View only");
  text("session-display", `Display ${(s.display ?? 0) + 1}`);
  text("session-agent", agentLabel);
  input("recovery").checked = s.reconnect_enabled === true;
  input("recovery").disabled = !s.session_id;
  element("session-agent").dataset.paused = String(!!s.human_paused);
  element<HTMLButtonElement>("pause").disabled = !connected || !s.control_allowed || controlBusy || s.control_owner === "human";
  element("pause").hidden = !connected || !s.control_allowed || s.control_owner === "human";
  element("pause").classList.toggle("soft", !!s.human_paused);
  const pauseLabel = s.human_paused ? "Resume Agent" : "Pause Agent";
  text("pause-label", pauseLabel);
  element("pause").title = s.human_paused ? "Resume Agent control" : "Pause Agent control";
  element<HTMLButtonElement>("disconnect").disabled = !s.session_id || controlBusy || busy;
  element<HTMLButtonElement>("connect").disabled = busy || connected || !invoke;
  element<HTMLFieldSetElement>("connection-fields").disabled = busy;
  element("connect").setAttribute("aria-busy", String(busy));
  text("connect-label", busy ? "Connecting…" : "Authorize and connect");
  if (!connected) {
    element("frame").hidden = true;
    element("empty").hidden = false;
    element("stale").hidden = true;
    resetMetrics();
    if (root.classList.contains("focus-mode")) setFocus(false);
  } else if (changedSession) {
    resetMetrics();
    element("frame").hidden = true;
    element("empty").hidden = false;
  }
  if (!imageAt && !videoFailed) {
    text("empty-title", connecting || connected ? "Connecting to the remote device" : lost ? "Session ended" : "No device connected");
    text("empty-description", connecting || connected ? "Waiting for the remote screen." : lost ? "Reconnect the device." : "Choose a device and enter the access password.");
    text("video-state", connecting || connected ? "Waiting for screen" : "Not connected");
    element("video-state").dataset.state = "idle";
  }
}
async function connect() {
  if (!invoke || busy || ["ready", "waiting_frame"].includes(status.state)) return;
  element("error").hidden = true;
  disconnectedByUser = false;
  busy = true;
  renderStatus(status);
  const saved = select("device").value;
  let args: Data = {
    mode: select("mode").value,
    display_index: Number(input("display").value),
    save_device: input("save").checked,
    remember_password: input("remember").checked,
    remember_unlock_password: input("remember-unlock").checked,
    persistent_authorization: input("authorize").checked,
    ...(saved
      ? { device_alias: saved }
      : {
          device_id: input("device-id").value.replace(/\s/g, ""),
          server: input("server").value,
          port: Number(input("port").value),
          ...(input("label").value ? { label: input("label").value } : {}),
        }),
  };
  if (!saved || input("password").value)
    args.password = input("password").value;
  if (input("remember-unlock").checked) args.unlock_password = input("saved-unlock-password").value;
  input("password").value = "";
  input("saved-unlock-password").value = "";
  hidePassword();
  try {
    const result = await invoke("connect", args);
    args = {};
    renderStatus(result);
    if (result.persistence_error)
      showError(new Error(result.persistence_error));
    await devices();
  } catch (error) {
    args = {};
    showError(error);
  } finally {
    busy = false;
    renderStatus(status);
  }
}
element("connect").onclick = () => {
  void connect();
};
element("connect-form").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
    void connect();
  }
});
input("recovery").onchange = async () => {
  input("recovery").disabled = true;
  try {
    await invoke("recovery", { enabled: input("recovery").checked });
    renderStatus(await invoke("status"));
  } catch (error) { showError(error); renderStatus(status); }
};
element("audio-play").onclick = async () => {
  const enabled = !audioPlayer.enabled;
  element<HTMLButtonElement>("audio-play").disabled = true;
  try {
    await audioPlayer.enable(enabled);
    audioPlayer.volume(Number(input("audio-volume").value));
    await invoke("audio", { enabled });
  } catch (error) { await audioPlayer.enable(false); showError(error); }
  finally { renderStatus(status); }
};
input("audio-volume").oninput = () => audioPlayer.volume(Number(input("audio-volume").value));
element("take-over").onclick = element("return-agent").onclick = async () => {
  if (controlBusy) return;
  setSessionMenu(false);
  controlBusy = true;
  humanInput.release();
  renderStatus(status);
  try {
    await invoke("control", { operation: ownsInput() ? "resume" : "take_over" });
    renderStatus(await invoke("status"));
  } catch (error) { showError(error); }
  finally { controlBusy = false; renderStatus(status); }
};
element("pause").onclick = async () => {
  if (controlBusy) return;
  controlBusy = true;
  renderStatus(status);
  try {
    await invoke("control", {
      operation: status.human_paused ? "resume" : "pause",
    });
    renderStatus(await invoke("status"));
  } catch (e) {
    showError(e);
  } finally {
    controlBusy = false;
    renderStatus(status);
  }
};
element("disconnect").onclick = async () => {
  if (controlBusy) return;
  setSessionMenu(false);
  controlBusy = true;
  disconnectedByUser = true;
  renderStatus(status);
  try {
    await closePreview();
    await invoke("control", { operation: "disconnect" });
    element("error").hidden = true;
    resetMetrics();
    renderStatus(await invoke("status"));
  } catch (e) {
    disconnectedByUser = false;
    showError(e);
  } finally {
    controlBusy = false;
    renderStatus(status);
  }
};
async function closePreview() {
  audioPlayer.flush();
  ++videoEpoch;
  player?.stop();
  player = undefined;
  videoSession = undefined;
  videoGeneration = undefined;
  videoStarting = videoFailed = false;
  element("video-retry").hidden = true;
  element("video-browser").hidden = true;
  element("panel-status").hidden = true;
}
async function startPreview() {
  if (player || videoStarting || videoFailed || document.hidden) return;
  const epoch = ++videoEpoch;
  videoSession = status.session_id;
  videoGeneration = status.generation;
  videoStarting = true;
  const failed = (error: Error) => {
    if (epoch !== videoEpoch) return;
    if (CROSSDESK_APPS && !usePreview &&
        ["VIDEO_POLICY_BLOCKED", "VIDEO_UNAVAILABLE", "VIDEO_UNSUPPORTED"].includes(error.message)) {
      player?.stop();
      player = undefined;
      usePreview = true;
      videoStarting = false;
      void startPreview();
      return;
    }
    videoFailed = true;
    showError(error);
    element("video-retry").hidden = false;
    element("video-browser").hidden = !CROSSDESK_APPS;
    element("stale").hidden = !imageAt;
    text("video-state", "Screen unavailable");
    element("video-state").dataset.state = "stale";
    if (!imageAt) {
      text("empty-title", "The screen cannot be shown right now");
      text("empty-description", "The session is still open. Try reloading the screen.");
    }
  };
  const presented = (info: FrameInfo) => {
    if (epoch !== videoEpoch) return;
    humanInput.setFrame({ ...info, ...(info.sourceSize ?? {}) });
    imageAt = Date.now();
    element("frame").hidden = false;
    element("empty").hidden = true;
    element("stale").hidden = true;
    const size = `${info.width} × ${info.height}`;
    const rate = info.fps > 0 ? `${info.fps.toFixed(1)} FPS` : "Measuring";
    if (size !== frameSize) { frameSize = size; text("resolution", size); }
    if (rate !== frameRate) { frameRate = rate; text("fps", rate); }
    element<HTMLButtonElement>("focus-view").disabled = false;
    text("video-state", usePreview ? "Preview" : "Live");
    element("video-state").dataset.state = "live";
  };
  try {
    if (usePreview) {
      audioPlayer.flush();
      element<HTMLButtonElement>("audio-play").disabled = true;
      input("audio-volume").disabled = true;
      element("error").hidden = true;
      text("panel-status", "Live video is unavailable. Showing a preview: up to 1 frame per second, no sound. Use the browser panel for smooth video.");
      element("panel-status").hidden = false;
      const preview = new PreviewPlayer(element<HTMLCanvasElement>("frame"), status.generation,
        (args) => invoke("preview", args), presented, failed);
      player = preview;
      preview.start();
      return;
    }
    const grant = await invoke("video_open");
    if (epoch !== videoEpoch || document.hidden) return;
    const video = new VideoPlayer(element<HTMLCanvasElement>("frame"), presented,
      failed, element<HTMLCanvasElement>("agent-cursor"), (bytes) => audioPlayer.accept(bytes));
    player = video;
    video.start(grant.url, grant.ticket, grant.protocol, grant.decoder);
  } catch (error) {
    failed(error instanceof Error ? error : new Error("VIDEO_UNAVAILABLE"));
  } finally {
    if (epoch === videoEpoch) videoStarting = false;
  }
}
element("video-retry").onclick = async () => {
  await closePreview();
  usePreview = false;
  element("error").hidden = true;
  await startPreview();
};
element("video-browser").onclick = async () => {
  try {
    const result = await app!.callServerTool({name: "crossdesk_open_browser", arguments: {view_id: context!.view_id}});
    if (result.isError) throw new Error("VIDEO_UNAVAILABLE");
    started = false;
    await closePreview();
    element("error").hidden = true;
    for (const name of ["connect", "pause", "disconnect"])
      element<HTMLButtonElement>(name).disabled = true;
    element("panel-status").hidden = false;
    element("panel-status").textContent = "The browser panel is open.";
  } catch (error) { showError(error); }
};
async function poll() {
  if (polling || !invoke || !started || document.hidden || busy || controlBusy || displayBusy) return;
  polling = true;
  try {
    renderStatus(await invoke("status"));
    if (videoSession && (videoSession !== status.session_id ||
        videoGeneration !== status.generation)) {
      if (videoFailed) element("error").hidden = true;
      await closePreview();
    }
    if (status.state !== "ready" || document.hidden) {
      await closePreview();
      return;
    }
    await startPreview();
    const stale = !!imageAt && Date.now() - imageAt > 2000;
    element("stale").hidden = !stale;
    if (stale) {
      text("video-state", "Waiting for screen");
      element("video-state").dataset.state = "stale";
      text("fps", "—");
      frameRate = "";
    }
  } catch (error) { showError(error); }
  finally { polling = false; }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) void closePreview();
  else void poll();
});
window.addEventListener("pagehide", () => {
  element<HTMLDialogElement>("unlock-dialog").close();
  hideUnlockToast();
  input("unlock-password").value = "";
  input("saved-unlock-password").value = "";
  void closePreview();
});
setInterval(() => {
  void poll();
}, 1000);
async function ready(next: Data) {
  if (
    started &&
    context?.view_id === next.view_id &&
    context?.view_generation === next.view_generation
  )
    return;
  if (started) await closePreview();
  context = next;
  element("panel-status").hidden = true;
  started = false;
  await invoke("ready");
  await devices();
  started = true;
  element<HTMLButtonElement>("connect").disabled = false;
  void operatorRefresh().catch(() => {});
  await poll();
}
async function start() {
  if (CROSSDESK_APPS) {
    const { App } = await import("@modelcontextprotocol/ext-apps");
    app = new App({ name: "CrossDesk MCP", version: "0.1.0" }, {});
    const names: Record<string, string> = {
      ready: "crossdesk_ui_ready",
      devices: "crossdesk_ui_list_devices",
      status: "crossdesk_ui_get_session",
      connect: "crossdesk_ui_connect",
      video_open: "crossdesk_video_open",
      preview: "crossdesk_ui_preview",
      control: "crossdesk_viewer_control",
      unlock: "crossdesk_ui_unlock",
      recovery: "crossdesk_ui_recovery",
      input: "crossdesk_ui_input",
      audio: "crossdesk_ui_audio",
      display: "crossdesk_ui_display",
    };
    let connected = false,
      initial: Data | undefined;
    invoke = async (name, args = {}) => {
      const result = await app!.callServerTool({
        name: names[name]!,
        arguments: {
          ...args,
          view_id: context!.view_id,
          view_generation: context!.view_generation,
          ui_token: context!.ui_token,
        },
      });
      const data =
        result.structuredContent ??
        JSON.parse((result.content?.[0] as Data)?.text ?? "{}");
      check(data);
      return name === "preview" ? (result._meta?.["crossdesk/preview"] as Data) ?? data : data;
    };
    app.ontoolresult = (result) => {
      const meta = result._meta?.["crossdesk/ui"] as Data | undefined;
      if (!meta) return;
      initial = { ...(result.structuredContent ?? {}), ...meta };
      if (connected) void ready(initial).catch(showError);
    };
    app.onteardown = async () => {
      await closePreview();
      return {};
    };
    await app.connect();
    connected = true;
    if (initial) await ready(initial);
  } else {
    let csrf = "";
    const request = async (path: string, body?: Data) =>
      check(
        await (
          await fetch("/api/" + path, {
            method: body ? "POST" : "GET",
            credentials: "same-origin",
            headers: body
              ? { "Content-Type": "application/json", "X-CrossDesk-CSRF": csrf }
              : {},
            body: body ? JSON.stringify(body) : undefined,
            cache: "no-store",
          })
        ).json(),
      );
    const bootstrap = new URLSearchParams(location.hash.slice(1)).get(
      "bootstrap",
    );
    history.replaceState(null, "", location.pathname);
    const result = bootstrap
      ? await request("bootstrap", { token: bootstrap })
      : await request("context");
    csrf = result.csrf;
    invoke = (name, args = {}) =>
      request(name, { ...args, view_id: context!.view_id });
    const previous = sessionStorage.getItem("crossdesk-view");
    const selected = bootstrap ? result : result.views.find((view: Data) => view.view_id === previous) ?? result.views.at(-1);
    await ready(selected);
    sessionStorage.setItem("crossdesk-view", selected.view_id);
  }
}
void start().catch(showError);
