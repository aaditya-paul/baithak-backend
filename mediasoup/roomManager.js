/**
 * Room Manager for mediasoup SFU
 * Handles room creation, participant management, and media routing
 */

class Room {
  constructor(roomId, router) {
    this.id = roomId;
    this.router = router;
    this.peers = new Map(); // peerId -> Peer
    this.createdAt = Date.now();
  }

  addPeer(peerId, peerData) {
    this.peers.set(peerId, {
      id: peerId,
      name: peerData.name || "Anonymous",
      transports: new Map(), // transportId -> Transport
      producers: new Map(), // producerId -> Producer
      consumers: new Map(), // consumerId -> Consumer
      joinedAt: Date.now(),
    });
    return this.peers.get(peerId);
  }

  getPeer(peerId) {
    return this.peers.get(peerId);
  }

  removePeer(peerId) {
    const peer = this.peers.get(peerId);
    if (!peer) return null;

    // Close all transports (this also closes producers/consumers)
    for (const transport of peer.transports.values()) {
      transport.close();
    }

    this.peers.delete(peerId);
    return peer;
  }

  getOtherPeers(excludePeerId) {
    return Array.from(this.peers.values()).filter(
      (p) => p.id !== excludePeerId
    );
  }

  getAllProducers() {
    const producers = [];
    for (const peer of this.peers.values()) {
      for (const producer of peer.producers.values()) {
        producers.push({
          producerId: producer.id,
          peerId: peer.id,
          peerName: peer.name,
          kind: producer.kind,
        });
      }
    }
    return producers;
  }

  isEmpty() {
    return this.peers.size === 0;
  }

  close() {
    for (const peer of this.peers.values()) {
      for (const transport of peer.transports.values()) {
        transport.close();
      }
    }
    this.peers.clear();
    this.router.close();
  }
}

class RoomManager {
  constructor() {
    this.rooms = new Map(); // roomId -> Room
    this.peerToRoom = new Map(); // peerId -> roomId
  }

  async createRoom(roomId, worker, routerOptions) {
    if (this.rooms.has(roomId)) {
      return this.rooms.get(roomId);
    }

    const router = await worker.createRouter(routerOptions);
    const room = new Room(roomId, router);
    this.rooms.set(roomId, room);

    console.log(`📦 Room created: ${roomId}`);
    return room;
  }

  getRoom(roomId) {
    return this.rooms.get(roomId);
  }

  getRoomForPeer(peerId) {
    const roomId = this.peerToRoom.get(peerId);
    return roomId ? this.rooms.get(roomId) : null;
  }

  joinRoom(roomId, peerId, peerData) {
    const room = this.rooms.get(roomId);
    if (!room) return null;

    this.peerToRoom.set(peerId, roomId);
    return room.addPeer(peerId, peerData);
  }

  leaveRoom(peerId) {
    const roomId = this.peerToRoom.get(peerId);
    if (!roomId) return null;

    const room = this.rooms.get(roomId);
    if (!room) return null;

    const peer = room.removePeer(peerId);
    this.peerToRoom.delete(peerId);

    // Cleanup empty rooms
    if (room.isEmpty()) {
      room.close();
      this.rooms.delete(roomId);
      console.log(`🗑️ Room deleted (empty): ${roomId}`);
    }

    return { peer, roomId };
  }

  getRoomStats() {
    const stats = [];
    for (const [roomId, room] of this.rooms) {
      stats.push({
        roomId,
        peerCount: room.peers.size,
        createdAt: room.createdAt,
      });
    }
    return stats;
  }
}

module.exports = { Room, RoomManager };
