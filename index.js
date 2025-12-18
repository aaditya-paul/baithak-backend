require("dotenv").config();

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const mediasoup = require("mediasoup");

const config = require("./mediasoup/config");
const { RoomManager } = require("./mediasoup/roomManager");
const { createSignalingHandlers } = require("./mediasoup/signaling");

const app = express();
app.use(express.json());
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

// Global state
let worker = null;
const roomManager = new RoomManager();

// Initialize mediasoup worker
async function initializeMediasoup() {
  console.log("🚀 Initializing mediasoup...");

  worker = await mediasoup.createWorker({
    logLevel: config.worker.logLevel,
    logTags: config.worker.logTags,
    rtcMinPort: config.worker.rtcMinPort,
    rtcMaxPort: config.worker.rtcMaxPort,
  });

  worker.on("died", (error) => {
    console.error("❌ mediasoup Worker died!", error);
    // In production: restart worker or exit process
    setTimeout(() => process.exit(1), 2000);
  });

  console.log(`✅ mediasoup Worker created (pid: ${worker.pid})`);
  return worker;
}

// Routes
app.get("/", (req, res) => {
  res.send("Baithak Server with mediasoup SFU is running");
});

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    worker: worker ? { pid: worker.pid } : null,
    rooms: roomManager.getRoomStats(),
  });
});

// Start server
async function start() {
  try {
    await initializeMediasoup();

    // Initialize signaling handlers
    createSignalingHandlers(io, roomManager, worker);

    const PORT = process.env.PORT || 5000;
    server.listen(PORT, () => {
      console.log(`🎥 Baithak SFU Server running on port ${PORT}`);
      console.log(
        `   RTC ports: ${config.worker.rtcMinPort}-${config.worker.rtcMaxPort}`
      );
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

start();
