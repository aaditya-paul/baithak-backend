const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
//
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*", // Allow all origins for MVP
    methods: ["GET", "POST"],
  },
});

app.get("/", (req, res) => {
  res.send("Baithak Signaling Server is running");
});

const users = {}; // roomId -> [socketId]
const socketToRoom = {}; // socketId -> roomId

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  socket.on("join-room", (roomId) => {
    // Basic In-Memory Room Management for Mesh
    if (users[roomId]) {
      // Limit room size for Mesh performance
      if (users[roomId].length >= 10) {
        socket.emit("room-full");
        return;
      }
      users[roomId].push(socket.id);
    } else {
      users[roomId] = [socket.id];
    }

    socketToRoom[socket.id] = roomId;
    socket.join(roomId);

    // Get all other users in this room (to connect with)
    const usersInRoom = users[roomId].filter((id) => id !== socket.id);

    // Send list of existing users to the new user so they can initiate connections
    socket.emit("all-users", usersInRoom);

    console.log(
      `User ${socket.id} joined room ${roomId}. Total: ${users[roomId].length}`
    );
  });

  // Relay signals directly between peers
  socket.on("signal", (payload) => {
    // payload: { userToSignal, signal, callerID }
    io.to(payload.userToSignal).emit("user-joined", {
      signal: payload.signal,
      callerID: payload.callerID,
    });
  });

  socket.on("returning-signal", (payload) => {
    // payload: { signal, callerID }
    io.to(payload.callerID).emit("receiving-returned-signal", {
      signal: payload.signal,
      id: socket.id,
    });
  });

  socket.on("disconnect", () => {
    const roomId = socketToRoom[socket.id];
    let room = users[roomId];
    if (room) {
      room = room.filter((id) => id !== socket.id);
      users[roomId] = room;
      // Notify others (optional cleanup for frontend)
      socket.to(roomId).emit("user-disconnected", socket.id);
    }
    console.log("User disconnected:", socket.id);
  });

  // Chat & Reactions (Broadcast to room)
  socket.on("send-message", ({ roomId, message, timestamp }) => {
    socket
      .to(roomId)
      .emit("receive-message", { sender: socket.id, message, timestamp });
  });

  socket.on("send-reaction", ({ roomId, reaction }) => {
    socket.to(roomId).emit("receive-reaction", { sender: socket.id, reaction });
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
