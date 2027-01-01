# File Explorer

[![React Native](https://img.shields.io/badge/React_Native-20232A?logo=react&logoColor=61DAFB)](https://reactnative.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![pnpm](https://img.shields.io/badge/pnpm-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

File Explorer is an Android file manager built with React Native. It combines local and removable storage with an authenticated remote workspace backed by an API and SFTP.

```mermaid
flowchart LR
    User[User] --> App[File Explorer]
    App --> Local[Internal and removable storage]
    App --> API[REST API]
    API --> SFTP[SFTP service]
```

## Why this project?

File Explorer began as an alternative to Android file managers overloaded with advertising and unable to cover both local storage and network access in one place.

The first goal was to work with local connections and Samba. The project then evolved into a local FTP-oriented file explorer and, finally, into the current remote model: the Android client communicates with an API that operates against an SFTP service. With a small API and an SFTP container running on Ubuntu - whether in a virtual machine or on a dedicated server - the same application can provide remote access to the server's files from outside the home network.

The Android application is the client of that system. Deployment, exposure to the internet and server hardening are separate responsibilities and are not automated by this repository.

## Features

| Area                  | Capabilities                                                                                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Local storage         | Browse internal and removable storage; create folders; rename, copy, move and delete entries; open compatible files; extract supported archives |
| Network workspace     | Authenticate and browse remote directories through the API; create folders; rename, copy, move and delete entries; upload and download files    |
| Background operations | Android shows indeterminate progress for longer operations and reports failures even when a short operation ends in the background              |
| Android sharing       | Share local files with other apps and receive files for upload to the remote workspace                                                          |
| File views            | List, compact-icon and large-icon modes, with the selected mode persisted between launches                                                      |
| Directory search      | Filter the current local or remote folder instantly by name, extensions or both                                                                 |
| Thumbnails            | Background generation and bounded caching of local image and video thumbnails, plus remote WebP thumbnail availability checks                   |
| Synchronization       | Directory versions avoid redundant reloads; remote changes arrive through a socket while the app and Network files screen are active            |
| Authentication        | JWT login, session restoration, refresh flow and secure token storage through the Android keychain                                              |
| Interface             | System light/dark theme, selection mode, path navigation, contextual actions and Android back-button handling                                   |

## Screenshots

<table>
  <tr>
    <td align="center"><strong>Local files</strong></td>
    <td align="center"><strong>Light theme</strong></td>
    <td align="center"><strong>Remote file actions</strong></td>
  </tr>
  <tr>
    <td><img src="screenshots/local-list-dark.jpg" alt="Local files displayed as a list in dark theme" width="260" /></td>
    <td><img src="screenshots/local-large-icons-light.jpg" alt="Local files displayed with large icons in light theme" width="260" /></td>
    <td><img src="screenshots/remote-video-actions-light.jpg" alt="Remote video thumbnails and contextual download, move, rename and delete actions in light theme" width="260" /></td>
  </tr>
  <tr>
    <td align="center"><strong>Device and Network</strong></td>
    <td align="center"><strong>Remote login</strong></td>
    <td align="center"><strong>Background download</strong></td>
  </tr>
  <tr>
    <td><img src="screenshots/drawer-network-dark.jpg" alt="Navigation drawer with Device and Network sections" width="260" /></td>
    <td><img src="screenshots/remote-login-dark.jpg" alt="Login screen for the remote workspace" width="260" /></td>
    <td><img src="screenshots/download-progress.jpg" alt="Android download notification with an indeterminate activity bar" width="260" /></td>
  </tr>
</table>

The user-facing navigation calls the remote area **Network** (`Red` in the Spanish interface). Internal names such as `ftp`, `FtpEntry` and `FTP_VERSION` remain in parts of the codebase for historical and compatibility reasons.

## Application flow

```mermaid
flowchart TD
    Start[App starts] --> Device[Device storage]
    Device --> Root[Internal or removable storage]
    Device --> Network[Network]
    Network --> Session{Valid session?}
    Session -->|No| Login[Authenticate]
    Session -->|Yes| Remote[Remote files]
    Login --> Remote

    Root --> LocalOps[Local file operations]
    Remote --> RemoteOps[Upload, download, copy, move or delete]
    LocalOps --> Results[Operation feedback]
    RemoteOps --> Results
```

Android waits 1.5 seconds before showing progress. If a shorter operation fails in the background, Android can show the final error and its details without a preceding progress notification. In the foreground, operation errors are shown in the app.

The search icon sits beside the selection controls, before the view buttons. It opens a row below the toolbar with a name field and a compact extension picker. Names match partially without case sensitivity, and several extensions can be selected. Filtering uses the directory entries already loaded in memory and updates as the filters change.

The clear icon resets both filters. Hiding search or navigating to another directory also resets them. While filtering, Select all applies to the visible results. If the last file of a selected extension disappears, that filter stays selected and can be cleared or deselected in the picker.

## Architecture

Screens use application state and operation contexts instead of constructing platform services themselves. `AppContextProvider` holds shared state; `OperationProvider` creates the services and injects their dependencies into the managers.

```mermaid
flowchart TD
    UI[Screens and components] --> State[AppContextProvider]
    UI --> Context[OperationProvider]
    Context --> State
    Context --> Auth[TokenAuthManager]
    Context --> API[AxiosApiClient]
    Context --> Local[LocalFileManager]
    Context --> Remote[RemoteFileManager]

    Auth --> Storage[Storage interface]
    Storage --> Keychain[KeychainStorage]
    Local --> LocalOps[LocalFileOperation interface]
    Remote --> RemoteOps[RemoteFileOperation interface]
    LocalOps --> NativeOps[Native Android implementation]
    RemoteOps --> NativeOps[Native Android implementation]
    API --> Backend[REST API]
    Backend --> SFTP[SFTP service]
```

| Layer                          | Responsibility                                                                                              |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Screens and components         | Render directories, collect input and trigger typed requests                                                |
| App and operation contexts     | Expose shared state, compose dependencies and coordinate API/local request execution                        |
| `AuthManager`                  | Log in, restore or clear a session, refresh tokens and coordinate secure token persistence                  |
| `ApiClient`                    | Encapsulate the HTTP contract and normalize successful and failed responses                                 |
| `LocalFileManager`             | Coordinate local listing, file operations, directory versions and restoration                               |
| `RemoteFileManager`            | Coordinate uploads, downloads and remote file operations, progress and completion                           |
| Interfaces and implementations | Isolate the filesystem, secure storage, permissions, thumbnails and native operations from React components |

### Native file access

`LocalFileManager` and `RemoteFileManager` receive native operation contracts through their constructors. Android performs directory listing, local operations and upload preparation with its own filesystem APIs; TypeScript receives typed directory entries and operation results.

`NativeLocalFileOperation` returns the internal storage root through `getInternalRoot()` and provides removable storage updates to the operation context. Native bridge shapes and adapter configuration live in `src/types`; managers depend on the behavior interfaces in `src/utils`. The concrete adapters for roots, operations, storage and permissions are created outside the managers, which keeps platform details replaceable and prevents managers from constructing their own dependencies.

Android updates its media index after local changes and downloads, including reconciliation after interrupted operations. Indexing runs independently of the operation result. Local file operations commit before updating the thumbnail cache, so cache failures leave the committed result intact.

Local filesystem failures caused by insufficient space (`ENOSPC`) or an exhausted local quota (`EDQUOT`) produce `LOCAL_STORAGE_FULL`. The existing dialogs and Android notifications show a specific destination storage message, and the operation follows its existing rollback and cleanup flow. Directory creation and destination reservation preserve the filesystem cause so failures during preparation can be identified too. Remote storage quota errors remain the API's responsibility.

### Images and thumbnails

Application icons, backgrounds and loading visuals are bundled as WebP assets. Remote thumbnails are served by the API as WebP; the client checks their availability through `HEAD` and builds an authenticated image source for responses with `Content-Type: image/webp`. Pending and unavailable responses retain their existing handling. Thumbnail URLs use the original file name, including its extension.

The Android thumbnail generator continues to create and cache local thumbnails as JPEG.

### Remote updates and errors

The remote socket pauses when the app leaves the foreground or the Network files screen loses focus. Returning to the foreground reloads the current remote directory when that screen is still active and reconnects the socket. Failed connections receive three retries after 1, 2 and 3 seconds, followed by another attempt every 15 seconds while the app and screen remain active. Connected sessions are renewed every 10 minutes.

API errors retain their code, message and details rather than becoming generic connection failures. The native upload client can receive early HTTP errors while sending a multipart body over HTTP/2, and preserves a complete error response even if reading it ends with a stream reset. Connection failures use the server connection message; unrecognized failures use the generic operation failure message.

### Received files

Files received from another app are prepared in private storage for upload. Their records support cleanup when a share is cancelled or finished, and stale pending shares are checked on startup. A pending share becomes eligible for cleanup after 15 minutes without activity; preparation and active uploads are protected from expiry.

### Session and token handling

`OperationProvider` creates a dedicated Axios instance and injects it into `AxiosApiClient`. Application consumers depend on the `ApiClient` and `AuthManager` interfaces; `TokenAuthManager` coordinates the Android token lifecycle through those contracts and secure storage.

After login or refresh, `TokenAuthManager` supplies the access token to the API client. `AxiosApiClient` installs it in an interceptor on its injected HTTP instance and adds the `Authorization` header to requests. The previous interceptor is replaced when the token changes and removed on logout.

The login button shows its activity indicator during credential submission, saved-session restoration and manual restoration retries. Logout permits one token renewal and one additional logout attempt when the API rejects the access token.

The access token and refresh token are also stored through the generic `Storage` interface backed by `KeychainStorage`. This secure persistence lets native operations and other application components obtain the current token without depending on Axios, and supports session restoration after restarting the app. Tokens are removed after a successful logout or when their refresh flow is no longer valid. Token writes and deletion are ordered so an in-flight refresh cannot restore a session after logout. Non-secret interface preferences, such as the selected view mode, use the native SQLite-backed database.

## Technical stack

- React Native 0.89.1 and React 19.3.1
- TypeScript
- React Navigation
- Axios
- React Native Keychain
- React Native Gesture Handler and Reanimated
- pnpm
- Native Android modules for file operations, storage discovery, SQLite persistence and thumbnails

React Native and its companion tooling are aligned at 0.89.1. Babel 7, ESLint 9 and TypeScript 6 remain on their supported major versions. Android uses Kotlin 2.3.21 and Gradle 9.4.1, matching the React Native template. Both compile and target SDK versions are set to API 37.

## Installation

### Prerequisites

- Node.js 22.13+, 24.3+ or 26+
- pnpm 12.31.0
- JDK 17
- Android SDK Platform 37.0 and Build Tools 37.0.0
- Android NDK 28.2.13676358
- Android emulator or physical device
- Compatible backend API reachable from the device

### Setup

```bash
git clone https://github.com/HattoriHanzo-Ronin/file-explorer.git
cd file-explorer
pnpm install --frozen-lockfile
cp .env.example .env
```

Set the backend URL in `.env`:

```env
API_URL=http://<api-host>:<port>
```

The API address must be reachable from the Android device or emulator. Do not commit real addresses, credentials or tokens.

Start Metro and run the Android application:

```bash
pnpm start
pnpm android
```

## Quality checks

```bash
pnpm audit
pnpm lint
pnpm format:check
pnpm exec tsc --noEmit
pnpm test --runInBand
```

The Jest suite runs the application shell with native navigation adapters mocked and covers the core application logic:

- `ApiClient`: API responses, remote validation, directory versions, socket lifecycle, WebP thumbnail availability and authenticated image sources.
- `OperationProvider` and the remote files screen: socket retry timing, suspension, reconnection and directory refresh when the app resumes.
- `AuthManager`: login, token persistence, session restoration and cleanup.
- `LoadingManager` and `FileUtils`: concurrent loading state, validation, hashing and file classification.
- `LocalFileManager` and `RemoteFileManager`: local and remote operations, collisions, background-operation state, completion handling and propagation of local storage exhaustion errors.
- `UiUtils` and the overflow menu: operation messages, dialog submission and validation feedback.
- Directory search: combined name and extension filters, clearing and hiding search, directory changes, disappearing extensions and filtered selection in local and remote listings.

The tests live under `tests/` and mirror the source structure. The app-shell mounting test is in `tests/app.test.tsx`.

## Project structure

```text
file-explorer/
|-- android/                  # Native Android project and modules
|-- ios/                      # React Native iOS project (not verified)
|-- src/
|   |-- app/
|   |   |-- ftp/              # Internal route name; displayed as Network
|   |   `-- local/
|   |-- components/
|   |-- constants/
|   |-- hooks/
|   |-- styles/
|   |-- types/
|   |-- ui/                   # Loading state manager
|   `-- utils/
|       |-- api/
|       |   `-- impl/
|       |-- auth/
|       |   `-- impl/
|       |-- files/
|       |   `-- impl/
|       |-- operations/
|       |-- permissions/
|       |   `-- impl/
|       |-- sharing/
|       |   `-- impl/
|       |-- storage/
|       |   `-- impl/
|       `-- thumbnails/
|           `-- impl/
|-- tests/                    # App, component and utility tests
|-- screenshots/              # README screenshots
|-- package.json
`-- README.md
```

## Key decisions

- **User-facing Network section:** the interface uses the broader label `Red` instead of exposing the historical FTP implementation name.
- **API-mediated SFTP access:** the Android client talks to the REST API; it does not connect directly to the SFTP server.
- **Dependency injection:** file managers receive filesystem, native-operation, storage and permission contracts composed by `OperationProvider`.
- **Secure cross-component session state:** Axios keeps the active authorization interceptor in memory, while Keychain-backed storage makes tokens available to native operations and session restoration.
- **Native background work:** Android owns long-running file operations and shows their progress and results in system notifications.
- **All-or-nothing transfers:** interrupted or failed transfers restart from zero rather than resuming partial data.
- **Local operation recovery:** coordinated paths, staged writes and persisted operation records support cleanup and recovery after failures or interruptions, including downloads written to local storage.
- **Version-based refresh:** lightweight directory versions avoid unnecessary content reloads.
- **Separate preference storage:** the selected directory view mode belongs in native SQLite storage; authentication secrets do not. The application theme follows the system setting.

## Scope and verification notes

- The screenshots verify the Android interface, the `Red` label, view modes, contextual file actions and a background download notification.
- The source verifies constructor injection, the filesystem and remote-operation contracts, Axios interceptor handling, Keychain-backed storage and the current toolchain versions.
- The supplied technical PDF documents the API/SFTP boundary and previous device checks, but it explicitly does not verify the server deployment, iOS builds, release signing or publication.
- Samba describes the project's origin, not a feature claimed for the current client.

## License

This project is licensed under the [MIT License](LICENSE).
