package com.studyhaven.realtime;

import java.time.Instant;
import java.util.UUID;

/** Every message the server publishes: an event id, a type, the room, the sender, the server time and a payload. */
public record RoomEvent(UUID id, String type, UUID roomId, UUID senderId, Instant timestamp, Object payload) {
    public static RoomEvent of(String type, UUID roomId, UUID senderId, Object payload) { return new RoomEvent(UUID.randomUUID(), type, roomId, senderId, Instant.now(), payload); }
}
