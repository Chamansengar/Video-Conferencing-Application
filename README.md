# Convo — Peer-to-Peer Video Conferencing

A full-stack WebRTC video conferencing platform built with **React**, **Vite**, **Node.js**, **Express**, and **Socket.IO**. Convo delivers direct peer-to-peer audio/video calls with optional client-side end-to-end encryption (E2EE), a pre-call device lobby, adaptive layouts, real-time chat, screen sharing, and session recording — without relying on third-party media relay servers.

---

## Features

| Feature | Description |
|---|---|
| **Pre-Call Lobby** | Test microphone input levels, switch audio/video devices, toggle mic/camera before joining, and apply live camera effects |
| **Client-Side Camera Effects** | Canvas2D video processing (`Original`, `Backdrop Blur`, `Studio Light`, `Warm Tone`, `Monochrome`) transmitted over WebRTC |
| **Adaptive Video Layouts** | Automatic **1:1 Picture-in-Picture (PiP)** with view swap, responsive **Grid**, and **Speaker Spotlight** with tile pinning |
| **Thumb-Friendly Floating Dock** | Centered bottom control bar for mute, camera, screen share, chat, hand raise, quick signals, effects, recording, and leave |
| **Clear Status Feedback** | Real-time WebRTC RTT connection quality bars, voice activity speaking rings, mute badges, typing cues, and hand-raise indicators |
| **End-to-End Encryption (E2EE)** | Optional passcode-based media frame transformation via WebRTC Insertable Streams |
| **Screen Sharing** | Share a screen, window, or browser tab seamlessly using `replaceTrack` |
| **In-Meeting Chat & People Drawer** | Tabbed sidebar with persistent room chat history, unread counter, typing indicators, and participant status controls |
| **Session Recording** | Record calls locally as `.webm` using `MediaRecorder` + Web Audio mixing, upload to server, and stream with HTTP 206 range requests |
| **Scheduling & Calendar Export** | Schedule encrypted or standard calls, search/filter meetings, copy invite links, and export `.ics` calendar invites |
| **JWT & Guest Access** | Host registration/login with `bcryptjs` + JWT, or instant 24-hour guest sessions with just a display name |
| **Adaptive Database** | Connects to MongoDB Atlas and automatically falls back to a local JSON store (`backend/data/fallback_db.json`) if unavailable |

---

## Architecture

```
+----------------------------------------------------------+
|                    CLIENT (React + Vite)                 |
|                                                          |
|  AuthContext    Dashboard    PreCallLobby   MeetingRoom  |
|     (JWT)      (Schedule)     (Devices)    (WebRTC+Chat) |
|                    |                            |        |
|               REST API                     Socket.IO     |
+--------------------+----------------------------+--------+
                     |                            |
+--------------------+----------------------------+--------+
|                SERVER (Express + Socket.IO)              |
|                                                          |
|   Auth API      Meetings API     Recordings API   Static |
|  (JWT+Bcrypt)      (CRUD)        (Upload/206)     (dist) |
|                     |                                    |
|           +---------+---------+                          |
|           |  Database Layer   |                          |
|           | MongoDB <-> JSON  |                          |
|           +-------------------+                          |
+----------------------------------------------------------+
```

**Signaling Flow:** The Node.js server relays WebRTC SDP offers/answers, ICE candidates, chat messages, and media/status signals (`audio`, `video`, `screen`, `hand`, `typing`, `signal-reaction`). All audio and video media streams directly peer-to-peer.

---

## Getting Started (Local Development)

### Prerequisites

- **Node.js** v18+ and **npm**
- **MongoDB** (optional — the backend automatically falls back to `backend/data/fallback_db.json` if MongoDB is unreachable)

### 1. Clone the Repository

```bash
git clone https://github.com/Chamansengar/Video-Conferencing-Application.git
cd Video-Conferencing-Application
```

### 2. Install Dependencies

Install packages for the monorepo root, backend, and frontend:

```bash
npm run install-all
```

Or install each workspace individually:

```bash
npm install
npm install --prefix backend
npm install --prefix frontend
```

### 3. Configure Environment Variables

Create a `.env` file inside `backend/`:

```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/video-conf
JWT_SECRET=your-super-secret-key
```

> **Note:** If `MONGO_URI` is omitted or unreachable, the server logs a warning and uses `backend/data/fallback_db.json`.

### 4. Run the Application

Start both backend (`:5000`) and frontend (`:5173`) concurrently:

```bash
npm run dev
```

Or run them separately:

```bash
npm run backend    # Express + Socket.IO on http://localhost:5000
npm run frontend   # Vite dev server on http://localhost:5173
```

Open **[http://localhost:5173](http://localhost:5173)** in your browser.

---

## Free Cloud Deployment (Render + MongoDB Atlas)

`backend/server.js` automatically serves the production build from `frontend/dist` when present, and `useWebRTC.js` connects Socket.IO to `window.location.origin` in production builds (or `VITE_BACKEND_URL` if split across hosts).

1. **Create a free MongoDB Atlas cluster (M0):**
   - Allow network access (`0.0.0.0/0`), create a database user, and copy your `mongodb+srv://...` connection string.
2. **Create a Web Service on Render:**
   - **Build Command:**
     ```bash
     npm install --prefix backend && npm install --include=dev --prefix frontend && npm run build --prefix frontend
     ```
     *(Using `--include=dev` ensures Vite is installed even when `NODE_ENV=production` is set.)*
   - **Start Command:**
     ```bash
     npm start --prefix backend
     ```
   - **Environment Variables:**
     - `NODE_ENV=production`
     - `MONGO_URI=<your-mongodb-atlas-uri>`
     - `JWT_SECRET=<strong-random-secret>`

> **Note on Ephemeral Storage:** On free-tier hosts, local files (`backend/data/fallback_db.json` and `backend/uploads/`) reset on sleep or redeploy. Using `MONGO_URI` persists users, meetings, and chat history; for persistent recordings across restarts, connect an external object store.

---

## Keyboard Shortcuts (In-Call)

| Key | Action |
|---|---|
| `M` | Mute / Unmute microphone |
| `V` | Enable / Disable camera |
| `H` | Raise / Lower hand |
| `C` | Open / Close chat drawer |
| `?` | Toggle shortcuts reference |

---

## Project Structure

```
Video-Conferencing-Application/
├── package.json                       # Monorepo scripts (concurrently)
├── .gitignore
├── README.md
│
├── backend/
│   ├── server.js                      # Express API, static dist serving & Socket.IO signaling
│   ├── package.json
│   ├── .env                           # Environment variables (gitignored)
│   ├── config/
│   │   └── db.js                      # MongoDB connection + JSON fallback store
│   ├── models/
│   │   └── schemas.js                 # Mongoose schemas + unified DB abstraction
│   ├── routes/
│   │   ├── auth.js                    # Register, Login, Guest, Profile
│   │   ├── meetings.js                # Schedule, List, Verify room codes
│   │   └── recordings.js              # Upload & HTTP 206 range streaming
│   ├── data/                          # Fallback JSON database (auto-created)
│   └── uploads/                       # Uploaded recording files (gitignored)
│
└── frontend/
    ├── index.html
    ├── vite.config.js                 # Vite config with /api proxy to :5000
    ├── package.json
    └── src/
        ├── main.jsx                   # React entry point
        ├── App.jsx                    # Router, ProtectedRoute & AuthPortal
        ├── components/
        │   ├── Dashboard.jsx          # Stats, scheduling, search/filter & recordings
        │   ├── MeetingRoom.jsx        # Pre-call lobby, adaptive stage, dock & chat/people
        │   ├── Icons.jsx              # Vector SVG icon library
        │   └── Toast.jsx              # Dismissible toast notification system
        ├── context/
        │   └── AuthContext.jsx        # JWT auth state provider
        ├── hooks/
        │   └── useWebRTC.js           # Peer connections, stats, devices & media toggles
        ├── utils/
        │   ├── e2ee.js                # End-to-end encryption (Insertable Streams)
        │   ├── audioMixer.js          # Web Audio API track mixing for recordings
        │   └── videoEffects.js        # Canvas2D client-side camera effects
        └── styles/
            └── index.css              # Design tokens, greyish-white contrast & layouts
```

---

## API Reference

All routes are prefixed with `/api`. In development, Vite proxies `/api/*` to `http://localhost:5000`.

### Authentication

| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `POST` | `/api/auth/register` | Create a new host account | No |
| `POST` | `/api/auth/login` | Log in with email & password | No |
| `POST` | `/api/auth/guest` | Generate a 24-hour guest session token | No |
| `GET` | `/api/auth/profile` | Fetch authenticated user profile | Yes |

### Meetings

| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `POST` | `/api/meetings/schedule` | Schedule a new meeting (with optional E2EE passcode) | Yes |
| `GET` | `/api/meetings/list` | List active/upcoming meetings | Yes |
| `GET` | `/api/meetings/verify/:roomId` | Verify scheduled or ad-hoc `xxx-xxx-xxx` room ID | No |

### Recordings

| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `POST` | `/api/recordings/upload` | Upload a recorded `.webm` / `.mp4` session | Yes |
| `GET` | `/api/recordings/list` | List saved recordings | Yes |
| `GET` | `/api/recordings/stream/:fileName` | Stream recording with HTTP 206 byte-range support | No |

### Health Check

| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `GET` | `/api/health` | Server status and active database mode | No |

---

## Socket.IO Events

### Client to Server

| Event | Payload | Description |
|---|---|---|
| `join-room` | `{ roomId, userId, username }` | Join a meeting room |
| `signal` | `{ targetSocketId, signalData }` | Relay WebRTC SDP offer/answer or ICE candidate |
| `chat-message` | `string` | Send a persistent chat message to the room |
| `toggle-media` | `{ trackType, isEnabled }` | Broadcast state (`audio`, `video`, `screen`, `hand`, `typing`, `signal-reaction`) |

### Server to Client

| Event | Payload | Description |
|---|---|---|
| `room-users` | `[{ socketId, userId, username }]` | Existing participants sent on join |
| `peer-joined` | `{ socketId, userId, username }` | Notify room when a new peer joins |
| `peer-left` | `{ socketId }` | Notify room when a peer disconnects |
| `signal` | `{ senderSocketId, signalData }` | Incoming WebRTC signaling payload |
| `chat-history` | `ChatModel[]` | Existing room chat history on join |
| `chat-message` | `ChatModel` | Broadcast new chat message |
| `peer-media-toggled` | `{ socketId, trackType, isEnabled }` | Relay peer media/hand/typing/signal state |

---

## End-to-End Encryption

Convo supports optional E2EE using **WebRTC Insertable Streams** (Encoded Transform API):

1. When scheduling a meeting, the host enables **End-to-End Encryption (E2EE)** and sets a shared passcode.
2. Participants entering the room must enter the same passcode before entering the pre-call lobby.
3. Media frame payloads are transformed client-side before transmission and decoded on the receiving peer.
4. The signaling server never receives the encryption passcode or unencrypted media frames.

> **Browser Support:** Insertable Streams requires a Chromium-based browser (Chrome, Edge, Brave).

---

## License

This project is open source and available under the MIT License.
