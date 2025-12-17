require('dotenv').config();

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { AccessToken } = require("livekit-server-sdk");
const cors = require("cors");

const app = express();
app.use(express.json());
// app.use(
//   cors({
//     origin: "*", // ⚠️ fine for dev, lock this down in prod
//     methods: ["GET", "POST"],
//     allowedHeaders: ["Content-Type", "Authorization"],
//   })
// );
app.use(cors());
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

// LiveKit configuration
const LIVEKIT_API_KEY = process.env.LIVEKIT_API_KEY || "devkey";
const LIVEKIT_API_SECRET = process.env.LIVEKIT_API_SECRET || "secret";

app.get("/", (req, res) => {
  res.send("Baithak Server with LiveKit is running");
});

// Token generation endpoint for LiveKit
app.post("/token", async (req, res) => {
  try {
    const { roomName, participantName } = req.body;

    console.log(`\n=== TOKEN REQUEST ===`);
    console.log(`Room: ${roomName}`);
    console.log(`Participant: ${participantName}`);
    console.log(`API Key: ${LIVEKIT_API_KEY?.substring(0, 10)}...`);

    if (!roomName || !participantName) {
      return res.status(400).json({
        error: "roomName and participantName are required",
      });
    }

    if (!LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
      console.error("❌ LiveKit credentials not configured");
      return res.status(500).json({
        error: "Server configuration error",
      });
    }

    // Generate unique identity to avoid conflicts
    const identity = `${participantName}-${Date.now()}`;
    
    const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity: identity,
      name: participantName,
    });

    at.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    const token = await at.toJwt();

    console.log(`✅ Token generated successfully`);
    console.log(`Token (first 50 chars): ${token.substring(0, 50)}...`);
    console.log(`===================\n`);
    
    res.json({ token });
  } catch (error) {
    console.error("❌ Error generating token:", error);
    res.status(500).json({ error: "Failed to generate token" });
  }
});

// Room management
const rooms = {}; // roomId -> { odSocketId: { name } }
const socketToRoom = {}; // socketId -> roomId

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  socket.on("join-room", ({ roomId, userName }) => {
    // Initialize room if not exists
    if (!rooms[roomId]) {
      rooms[roomId] = {};
    }

    // Limit room size for mesh
    if (Object.keys(rooms[roomId]).length >= 10) {
      socket.emit("room-full");
      return;
    }

    // Store user info
    rooms[roomId][socket.id] = { name: userName || "Anonymous" };
    socketToRoom[socket.id] = roomId;
    socket.join(roomId);

    // Get all other users with their names
    const usersInRoom = Object.entries(rooms[roomId])
      .filter(([id]) => id !== socket.id)
      .map(([id, data]) => ({ id, name: data.name }));

    // Send list of existing users to the new user
    socket.emit("all-users", usersInRoom);

    console.log(
      `User ${userName} (${socket.id}) joined room ${roomId}. Total: ${
        Object.keys(rooms[roomId]).length
      }`
    );
  });

  // Relay WebRTC signals
  socket.on("signal", (payload) => {
    const roomId = socketToRoom[socket.id];
    const senderName = rooms[roomId]?.[socket.id]?.name || "Anonymous";

    io.to(payload.userToSignal).emit("user-joined", {
      signal: payload.signal,
      callerID: payload.callerID,
      callerName: senderName,
    });
  });

  socket.on("returning-signal", (payload) => {
    io.to(payload.callerID).emit("receiving-returned-signal", {
      signal: payload.signal,
      id: socket.id,
    });
  });

  socket.on("disconnect", () => {
    const roomId = socketToRoom[socket.id];
    if (roomId && rooms[roomId]) {
      delete rooms[roomId][socket.id];
      socket.to(roomId).emit("user-disconnected", socket.id);

      // Cleanup empty rooms
      if (Object.keys(rooms[roomId]).length === 0) {
        delete rooms[roomId];
      }
    }
    delete socketToRoom[socket.id];
    console.log("User disconnected:", socket.id);
  });

  // Chat
  socket.on("send-message", ({ roomId, message, timestamp }) => {
    const senderName = rooms[roomId]?.[socket.id]?.name || "Anonymous";
    socket.to(roomId).emit("receive-message", {
      sender: socket.id,
      senderName,
      message,
      timestamp,
    });
  });

  socket.on("send-reaction", ({ roomId, reaction }) => {
    const senderName = rooms[roomId]?.[socket.id]?.name || "Anonymous";
    socket.to(roomId).emit("receive-reaction", {
      sender: socket.id,
      senderName,
      reaction,
    });
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Baithak Server running on port ${PORT}`);
});
