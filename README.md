# CrossDesk — TechBench edition

TechBench's build of [CrossDesk](https://github.com/kunkundi/crossdesk), an open-source remote desktop for Windows, macOS and Linux. This fork connects to TechBench's own server instead of the public CrossDesk service and adds TechBench's remote support features: a support chat, access requests, support passwords managed from the TechBench dashboard, signed Windows updates and TechBench branding.

| | |
| --- | --- |
| Default server | `api.techbench.net:9099` (publicly trusted certificate, so no extra certificate is installed) |
| Admin dashboard | https://cd.techbench.net/admin (TechBench staff only) |
| Main branch | `custom`, based on upstream `mcp` |
| Server | Separate private repository (CrossDesk Server, TechBench edition) |
| License | [GPL-3.0-only](LICENSE), like the upstream project |

[What TechBench changed](#techbench-changes) · [Builds](#builds) · [Branches](#branches) · [Updating from upstream](#upstream) · [Documentation](#documentation) · [Source code requests](#source)

<a id="techbench-changes"></a>

## What TechBench changed

Changes to upstream files are marked `custom`; larger features live in their own files.

### Server and connections

- **TechBench server by default** in the desktop client, the CLI and the MCP. The upstream version check is disabled.
- **Request access:** in the password dialog, a technician can ask for access instead of typing a password. The remote computer shows Accept/Reject for 30 seconds; an accepted request lets that technician connect once.
- **Support passwords:** the device also accepts a support password set by TechBench in the dashboard, per device or per company, for unattended support.
- **Unattended access** (the Windows service) is turned on by the installer.

### Support chat

- A **Support** button (also in the Windows tray menu) opens a chat with TechBench. Users can add their name, company and phone, and attach a **screenshot** of the whole screen or a selected area (Windows).
- Replies open the chat automatically. Closed tickets clear the chat with "Your request was closed".
- On Windows with unattended access, the service relays chat messages, so the chat also works in Remote Desktop sessions.

### Updates

- **Windows auto-update** from `https://cd.techbench.net/updates/`. Each release is signed with TechBench's Ed25519 key; the client checks the signature and the SHA-256 before installing, and the Windows service installs it without asking for administrator rights. macOS and Linux are updated by hand.

### Look and quality

- **TechBench design:** navy sidebar (Home, DeskHub, Support, Settings, About), TechBench colors and logo, window 840×660. The product keeps the name CrossDesk.
- **Favorites:** the star in Recent devices adds a device to a Favorites group, shown with thumbnails.
- **Image quality:** higher starting bitrate and encoder settings tuned for NVIDIA, Windows Media Foundation and software encoding, through TechBench's fork of MiniRTC.
- **English only** installers and interface by default. Sponsor and donation links were removed.

<a id="builds"></a>

## Builds

All builds run in GitHub Actions and are started by hand. They upload installers as artifacts (kept 30 days) and never publish anything.

| Workflow | Output |
| --- | --- |
| `custom-windows.yml` | Windows x64 installer (`.exe`). Optional input `desktop_version`, for example `1.7.8.23`; it must be higher than the installed version for auto-update. |
| `custom-macos.yml` | macOS installers (`.pkg`) for Apple silicon and Intel, macOS 14 or later |
| `custom-linux.yml` | Debian/Ubuntu packages (`.deb`) for amd64 and arm64 |
| `custom-fedora.yml` | Fedora package (`.rpm`) converted from the amd64 `.deb` and test-installed |
| `custom-mcp.yml` | MCP package for Windows x64 |

```sh
gh workflow run custom-windows.yml -R mauricio842/crossdesk --ref custom -f desktop_version=1.7.8.23
```

The installers are not code-signed. Windows SmartScreen and macOS Gatekeeper show a warning the first time they run. The macOS app is only ad-hoc signed and not notarized.

Releases reach users through the downloads page of the TechBench dashboard, the TechBench website and, for Windows, the signed update feed. See [Build from source](docs/BUILD.md) to build locally.

<a id="branches"></a>

## Branches

| Branch | Status |
| --- | --- |
| `custom` | Default branch. Current release: 1.7.8.22. |
| `operator-sign-in` | On hold until a team decision: technician sign-in (dashboard account and 2FA) before starting connections, and direct IP connections removed. Built, not released. |
| `macos13` | Separate macOS 13 build for one user. Not released. |
| `mcp` | Mirror of the upstream branch. |

<a id="upstream"></a>

## Updating from upstream

```sh
git fetch upstream
git checkout custom
git merge upstream/mcp
```

Resolve conflicts, then look for new references to the upstream server (`grep -rn api.crossdesk.cn apps/desktop/src libs`) before building and testing.

<a id="documentation"></a>

## Documentation

- [User guide](docs/USER_GUIDE.md): installation, connections, session controls, settings and unattended access.
- [Build from source](docs/BUILD.md): dependencies, compilation and packaging.
- [Self-hosting](docs/SELF_HOSTING.md) and [Linux headless operation](docs/HEADLESS.md).
- [FAQ](docs/FAQ.md#english).
- MCP: [apps/mcp](apps/mcp/README.md). CLI: [apps/cli](apps/cli/README.md).

These guides come from the upstream project and describe its general behavior. Some technical documents are only available in Chinese upstream.

<a id="source"></a>

## Source code requests

CrossDesk is free software under [GPL-3.0-only](LICENSE). Anyone who received a TechBench build can ask for the matching source code at itgroup@techbench.net.

## Credits and license

CrossDesk is Copyright (c) 2026 JUNKUN DI and its contributors. Modified by TechBench. Licensed under [GPL-3.0-only](LICENSE). See the upstream [Privacy Policy](PRIVACY.md#english).

TechBench builds are not signed through upstream's SignPath program; that program covers only official upstream releases.
