# 🎥 Convo — Peer-to-Peer Video Conferencing

A premium, full-stack video conferencing platform built with **WebRTC**, **React**, and **Node.js**. Convo enables real-time peer-to-peer video calls with end-to-end encryption (E2EE), in-meeting chat, screen sharing, meeting recording, and a modern glassmorphic UI — all without relying on third-party media servers.

---

## ✨ Features

| Feature | Description |
|---|---|
| **Peer-to-Peer Video & Audio** | Direct WebRTC connections — no media relay servers, minimal latency |
| **End-to-End Encryption (E2EE)** | Optional passcode-based AES encryption via WebRTC Insertable Streams |
| **Screen Sharing** | Share your entire screen or a specific window during meetings |
| **In-Meeting Chat** | Persistent real-time chat with full message history per room |
| **Meeting Recording** | Record meetings locally as `.webm` files using the MediaRecorder API |
| **Meeting Scheduling** | Create, schedule, and manage meetings from a dashboard |
| **Guest Access** | Join meetings instantly with just a display name — no account required |
| **JWT Authentication** | Secure registration/login flow with bcrypt password hashing and JWT tokens |
| **Adaptive Database** | Automatically falls back from MongoDB Atlas to a local JSON file store |
| **Glassmorphic UI** | Dark-themed, premium interface with animations and responsive design |

---

## 🏗️ Architecture

```
┌──────────────────────────────────────────────────────────┐
│                      CLIENT (React + Vite)               │
│                                                          │
│  ┌─────────┐  ┌──────────────┐  ┌────────────────────┐  │
│  │ AuthCtx  │  │  Dashboard   │  │   MeetingRoom      │  │
│  │ (JWT)   │  │  (Schedule)  │  │  (WebRTC + Chat)   │  │
│  └─────────┘  └──────────────┘  └────────────────────┘  │
│                        │                │                │
│                   REST API        Socket.IO              │
│                        │                │                │
└────────────────────────┼────────────────┼────────────────┘
                         │                │
┌────────────────────────┼────────────────┼────────────────┐
│                      SERVER (Express + Socket.IO)        │
│                                                          │
│  ┌──────────┐  ┌──────────────┐  ┌──────────────────┐   │
│  │ Auth API │  │ Meetings API │  │ Recordings API   │   │
│  │ (JWT+BCR)│  │ (CRUD)       │  │ (Upload/Stream)  │   │
│  └──────────┘  └──────────────┘  └──────────────────┘   │
│                        │                                 │
│            ┌───────────┴───────────┐                     │
│            │   Database Layer      │                     │
│            │  MongoDB ↔ JSON File  │                     │
│            └───────────────────────┘                     │
└──────────────────────────────────────────────────────────┘
```

**Signaling Flow:** The server acts only as a signaling relay for WebRTC. All audio/video media flows directly between peers — the server never sees or processes media content.

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** v18+ and **npm**
- **MongoDB** (optional — the app auto-falls back to a local JSON file database)

### 1. Clone the Repository

```bash
git clone https://github.com/your-username/convo.git
cd convo
```

### 2. Install All Dependencies

From the project root, install dependencies for the root, backend, and frontend in one command:

```bash
npm run install-all
```

Or install each manually:

```bash
npm install                      # Root (concurrently)
npm install --prefix backend     # Backend
npm install --prefix frontend    # Frontend
```

### 3. Configure Environment Variables

Create a `.env` file inside the `backend/` directory:

```env
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/<dbname>
PORT=5000
JWT_SECRET=your-super-secret-key
```

> **Note:** If `MONGO_URI` is not set or MongoDB is unreachable, the server automatically falls back to a local JSON file database at `backend/data/fallback_db.json`.

### 4. Run the Application

Start both the backend and frontend concurrently:

```bash
npm run dev
```

Or run them individually:

```bash
npm run backend    # Starts Express + Socket.IO on port 5000
npm run frontend   # Starts Vite dev server on port 5173
```

### 5. Open in Browser

Navigate to **[http://localhost:5173](http://localhost:5173)** to access the application.

---

## 📁 Project Structure

```
Video Conferencing Application/
├── package.json                  # Monorepo root — concurrently scripts
├── .gitignore
│
├── backend/
│   ├── server.js                 # Express server + Socket.IO signaling
│   ├── package.json
│   ├── .env                      # Environment config (gitignored)
│   ├── config/
│   │   └── db.js                 # MongoDB connection + JSON fallback
│   ├── models/
│   │   └── schemas.js            # Mongoose schemas + unified DB abstraction
│   ├── routes/
│   │   ├── auth.js               # Register, Login, Guest, Profile
│   │   ├── meetings.js           # Meeting CRUD operations
│   │   └── recordings.js         # Recording upload & retrieval
│   ├── data/                     # Fallback JSON database (auto-created)
│   └── uploads/                  # Uploaded recording files
│
└── frontend/
    ├── index.html
    ├── vite.config.js            # Vite config with API proxy to :5000
    ├── package.json
    └── src/
        ├── main.jsx              # React entry point
        ├── App.jsx               # Router + Auth Portal + Route Guards
        ├── components/
        │   ├── Dashboard.jsx     # Meeting scheduler, list, join meeting
        │   └── MeetingRoom.jsx   # Video grid, controls, chat panel
        ├── context/
        │   └── AuthContext.jsx   # JWT auth state provider
        ├── hooks/
        │   └── useWebRTC.js      # WebRTC peer connection management
        ├── utils/
        │   ├── e2ee.js           # End-to-end encryption (Insertable Streams)
        │   └── audioMixer.js     # Audio mixing utility
        └── styles/
            └── index.css         # Global styles — glassmorphic dark theme
```

---

## 🔌 API Reference

All API routes are prefixed with `/api` and proxied through Vite in development.

### Authentication

| Method | Endpoint | Description | Auth Required |
|--------|----------|-------------|:---:|
| `POST` | `/api/auth/register` | Create a new account | ❌ |
| `POST` | `/api/auth/login` | Log in with email & password | ❌ |
| `POST` | `/api/auth/guest` | Get a guest session token | ❌ |
| `GET`  | `/api/auth/profile` | Fetch current user profile | ✅ |

### Meetings

| Method | Endpoint | Description | Auth Required |
|--------|----------|-------------|:---:|
| `POST` | `/api/meetings` | Schedule a new meeting | ✅ |
| `GET`  | `/api/meetings` | List all meetings | ✅ |
| `GET`  | `/api/meetings/:roomId` | Get meeting details by room ID | ✅ |

### Recordings

| Method | Endpoint | Description | Auth Required |
|--------|----------|-------------|:---:|
| `POST` | `/api/recordings/upload` | Upload a meeting recording | ✅ |
| `GET`  | `/api/recordings` | List all recordings | ✅ |

### Health Check

| Method | Endpoint | Description | Auth Required |
|--------|----------|-------------|:---:|
| `GET`  | `/api/health` | Server status & database mode | ❌ |

---

## 🔐 Socket.IO Events

The server uses Socket.IO for WebRTC signaling and real-time chat.

### Client → Server

| Event | Payload | Description |
|-------|---------|-------------|
| `join-room` | `{ roomId, userId, username }` | Join a meeting room |
| `signal` | `{ targetSocketId, signalData }` | Relay WebRTC SDP/ICE to a peer |
| `chat-message` | `string` (message content) | Send a chat message to the room |
| `toggle-media` | `{ trackType, isEnabled }` | Notify peers of audio/video toggle |

### Server → Client

| Event | Payload | Description |
|-------|---------|-------------|
| `room-users` | `[{ socketId, userId, username }]` | Existing participants on join |
| `peer-joined` | `{ socketId, userId, username }` | New peer entered the room |
| `peer-left` | `{ socketId }` | Peer disconnected |
| `signal` | `{ senderSocketId, signalData }` | Incoming WebRTC signaling data |
| `chat-message` | `ChatModel` document | Broadcast chat message |
| `chat-history` | `ChatModel[]` | Room chat history on join |
| `peer-media-toggled` | `{ socketId, trackType, isEnabled }` | Peer toggled media track |

---

## 🛡️ End-to-End Encryption

Convo supports optional E2EE using **WebRTC Insertable Streams** (Encoded Transform API):

1. When scheduling a meeting, the host can set an **E2EE passcode**
2. All participants entering the room must enter the same passcode
3. Media frames are encrypted with an **XOR cipher** derived from the passcode before leaving the sender
4. Frames are decrypted on the receiver side before playback
5. The server **never** has access to the encryption key or unencrypted media

> **Browser Support:** E2EE requires a Chromium-based browser (Chrome, Edge, Brave) with Insertable Streams support.

---

## 🛠️ Tech Stack

### Frontend
- **React 18** — UI components and state management
- **React Router v6** — Client-side routing with protected routes
- **Socket.IO Client** — Real-time bidirectional communication
- **Vite 5** — Lightning-fast HMR and build tooling
- **WebRTC API** — Peer-to-peer media streaming
- **MediaRecorder API** — Client-side meeting recording

### Backend
- **Node.js + Express** — REST API server
- **Socket.IO** — WebRTC signaling server
- **Mongoose + MongoDB Atlas** — Primary database (cloud)
- **JSON File Store** — Automatic local fallback database
- **JWT + bcryptjs** — Authentication and password security
- **Multer** — File upload handling for recordings

---

## 🧪 Development Tips

- The Vite dev server proxies all `/api` requests to `http://localhost:5000` — no CORS issues in development.
- The backend server has CORS configured to allow all origins (`*`) for local development.
- If MongoDB is unavailable, the app works fully with a local JSON file — great for offline development.
- Guest users receive a 24-hour JWT token; registered users get a 7-day token.
- Recording files are saved to `backend/uploads/` and are gitignored.

---

## 📜 License

This project is open source and available under the [MIT License](LICENSE).

---

<p align="center">
  Built with ❤️ using WebRTC, React, and Node.js
</p>
