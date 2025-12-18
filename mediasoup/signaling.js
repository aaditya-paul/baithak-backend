/**
 * Socket.io signaling handlers for mediasoup SFU
 * Handles WebRTC negotiation between clients and the SFU
 */

const config = require("./config");

function createSignalingHandlers(io, roomManager, worker) {
  io.on("connection", (socket) => {
    console.log(`🔌 Client connected: ${socket.id}`);

    // Get router RTP capabilities (client needs this to create device)
    socket.on("getRouterRtpCapabilities", async ({ roomId }, callback) => {
      try {
        let room = roomManager.getRoom(roomId);

        if (!room) {
          room = await roomManager.createRoom(roomId, worker, {
            mediaCodecs: config.router.mediaCodecs,
          });
        }

        callback({ rtpCapabilities: room.router.rtpCapabilities });
      } catch (error) {
        console.error("getRouterRtpCapabilities error:", error);
        callback({ error: error.message });
      }
    });

    // Join room
    socket.on("joinRoom", async ({ roomId, userName }, callback) => {
      try {
        let room = roomManager.getRoom(roomId);

        if (!room) {
          room = await roomManager.createRoom(roomId, worker, {
            mediaCodecs: config.router.mediaCodecs,
          });
        }

        const peer = roomManager.joinRoom(roomId, socket.id, {
          name: userName,
        });
        socket.join(roomId);

        // Get existing producers to consume
        const existingProducers = room
          .getAllProducers()
          .filter((p) => p.peerId !== socket.id);

        console.log(`👤 ${userName} (${socket.id}) joined room ${roomId}`);

        // Notify others
        socket.to(roomId).emit("newPeer", {
          peerId: socket.id,
          peerName: userName,
        });

        callback({
          peers: room.getOtherPeers(socket.id).map((p) => ({
            id: p.id,
            name: p.name,
          })),
          existingProducers,
        });
      } catch (error) {
        console.error("joinRoom error:", error);
        callback({ error: error.message });
      }
    });

    // Create WebRTC transport (for sending or receiving)
    socket.on(
      "createWebRtcTransport",
      async ({ roomId, direction }, callback) => {
        try {
          const room = roomManager.getRoom(roomId);
          if (!room) {
            return callback({ error: "Room not found" });
          }

          const peer = room.getPeer(socket.id);
          if (!peer) {
            return callback({ error: "Peer not found" });
          }

          const transport = await room.router.createWebRtcTransport(
            config.webRtcTransport
          );

          // Store transport
          peer.transports.set(transport.id, transport);

          // Handle transport close
          transport.on("dtlsstatechange", (dtlsState) => {
            if (dtlsState === "closed") {
              transport.close();
            }
          });

          transport.on("close", () => {
            peer.transports.delete(transport.id);
          });

          callback({
            id: transport.id,
            iceParameters: transport.iceParameters,
            iceCandidates: transport.iceCandidates,
            dtlsParameters: transport.dtlsParameters,
          });
        } catch (error) {
          console.error("createWebRtcTransport error:", error);
          callback({ error: error.message });
        }
      }
    );

    // Connect transport (DTLS handshake)
    socket.on(
      "connectTransport",
      async ({ roomId, transportId, dtlsParameters }, callback) => {
        try {
          const room = roomManager.getRoom(roomId);
          const peer = room?.getPeer(socket.id);
          const transport = peer?.transports.get(transportId);

          if (!transport) {
            return callback({ error: "Transport not found" });
          }

          await transport.connect({ dtlsParameters });
          callback({});
        } catch (error) {
          console.error("connectTransport error:", error);
          callback({ error: error.message });
        }
      }
    );

    // Produce media (client sends video/audio)
    socket.on(
      "produce",
      async (
        { roomId, transportId, kind, rtpParameters, appData },
        callback
      ) => {
        try {
          const room = roomManager.getRoom(roomId);
          const peer = room?.getPeer(socket.id);
          const transport = peer?.transports.get(transportId);

          if (!transport) {
            return callback({ error: "Transport not found" });
          }

          const producer = await transport.produce({
            kind,
            rtpParameters,
            appData: { ...appData, peerId: socket.id, peerName: peer.name },
          });

          peer.producers.set(producer.id, producer);

          producer.on("transportclose", () => {
            producer.close();
            peer.producers.delete(producer.id);
          });

          // Notify all other peers about new producer
          socket.to(roomId).emit("newProducer", {
            producerId: producer.id,
            peerId: socket.id,
            peerName: peer.name,
            kind: producer.kind,
          });

          console.log(`📹 Producer created: ${kind} from ${peer.name}`);

          callback({ id: producer.id });
        } catch (error) {
          console.error("produce error:", error);
          callback({ error: error.message });
        }
      }
    );

    // Consume media (client receives video/audio from another peer)
    socket.on(
      "consume",
      async (
        { roomId, transportId, producerId, rtpCapabilities },
        callback
      ) => {
        try {
          const room = roomManager.getRoom(roomId);
          const peer = room?.getPeer(socket.id);
          const transport = peer?.transports.get(transportId);

          if (!transport) {
            return callback({ error: "Transport not found" });
          }

          if (!room.router.canConsume({ producerId, rtpCapabilities })) {
            return callback({ error: "Cannot consume" });
          }

          const consumer = await transport.consume({
            producerId,
            rtpCapabilities,
            paused: true, // Start paused, resume after client is ready
          });

          peer.consumers.set(consumer.id, consumer);

          consumer.on("transportclose", () => {
            peer.consumers.delete(consumer.id);
          });

          consumer.on("producerclose", () => {
            peer.consumers.delete(consumer.id);
            socket.emit("consumerClosed", { consumerId: consumer.id });
          });

          callback({
            id: consumer.id,
            producerId: consumer.producerId,
            kind: consumer.kind,
            rtpParameters: consumer.rtpParameters,
            producerPeerId: consumer.appData?.peerId,
          });
        } catch (error) {
          console.error("consume error:", error);
          callback({ error: error.message });
        }
      }
    );

    // Resume consumer (after client is ready to receive)
    socket.on("resumeConsumer", async ({ roomId, consumerId }, callback) => {
      try {
        const room = roomManager.getRoom(roomId);
        const peer = room?.getPeer(socket.id);
        const consumer = peer?.consumers.get(consumerId);

        if (!consumer) {
          return callback({ error: "Consumer not found" });
        }

        await consumer.resume();
        callback({});
      } catch (error) {
        console.error("resumeConsumer error:", error);
        callback({ error: error.message });
      }
    });

    // Pause/resume producer
    socket.on("pauseProducer", async ({ roomId, producerId }, callback) => {
      try {
        const room = roomManager.getRoom(roomId);
        const peer = room?.getPeer(socket.id);
        const producer = peer?.producers.get(producerId);

        if (producer) {
          await producer.pause();

          socket.to(roomId).emit("producerPaused", {
            producerId,
            peerId: socket.id,
          });
        }
        callback({});
      } catch (error) {
        callback({ error: error.message });
      }
    });

    socket.on("resumeProducer", async ({ roomId, producerId }, callback) => {
      try {
        const room = roomManager.getRoom(roomId);
        const peer = room?.getPeer(socket.id);
        const producer = peer?.producers.get(producerId);

        if (producer) {
          await producer.resume();

          socket.to(roomId).emit("producerResumed", {
            producerId,
            peerId: socket.id,
          });
        }
        callback({});
      } catch (error) {
        callback({ error: error.message });
      }
    });

    // Close producer (when user turns off camera/mic)
    socket.on("closeProducer", async ({ roomId, producerId }, callback) => {
      try {
        const room = roomManager.getRoom(roomId);
        const peer = room?.getPeer(socket.id);
        const producer = peer?.producers.get(producerId);

        if (producer) {
          producer.close();
          peer.producers.delete(producerId);

          // Notify others
          socket.to(roomId).emit("producerClosed", {
            producerId,
            peerId: socket.id,
          });
        }
        callback({});
      } catch (error) {
        callback({ error: error.message });
      }
    });

    // Leave room
    socket.on("leaveRoom", ({ roomId }) => {
      handleDisconnect(socket, roomManager, roomId);
    });

    // Disconnect
    socket.on("disconnect", () => {
      const result = roomManager.leaveRoom(socket.id);
      if (result) {
        const { peer, roomId } = result;
        socket.to(roomId).emit("peerLeft", {
          peerId: socket.id,
          peerName: peer.name,
        });
        console.log(`👋 ${peer.name} disconnected from ${roomId}`);
      }
    });

    // Chat messages (keep existing functionality)
    socket.on("send-message", ({ roomId, message, timestamp }) => {
      const room = roomManager.getRoom(roomId);
      const peer = room?.getPeer(socket.id);
      const senderName = peer?.name || "Anonymous";

      socket.to(roomId).emit("receive-message", {
        sender: socket.id,
        senderName,
        message,
        timestamp,
      });
    });

    socket.on("send-reaction", ({ roomId, reaction }) => {
      const room = roomManager.getRoom(roomId);
      const peer = room?.getPeer(socket.id);
      const senderName = peer?.name || "Anonymous";

      socket.to(roomId).emit("receive-reaction", {
        sender: socket.id,
        senderName,
        reaction,
      });
    });
  });
}

function handleDisconnect(socket, roomManager, roomId) {
  const result = roomManager.leaveRoom(socket.id);
  if (result) {
    socket.to(roomId).emit("peerLeft", {
      peerId: socket.id,
      peerName: result.peer.name,
    });
  }
  socket.leave(roomId);
}

module.exports = { createSignalingHandlers };
