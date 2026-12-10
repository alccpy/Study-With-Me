package com.studyhaven.realtime;

import com.studyhaven.security.SlidingWindowLimiter;
import java.security.Principal;
import java.time.Clock;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.stereotype.Controller;

/** Player movement and status. The server keeps the last value, checks it, and tells the room. Too-fast or invalid messages are dropped. */
@Controller
public class RoomLiveController {
    public static final int MOVES_PER_SECOND = 20;
    private final PresenceService presence;
    private final RoomBroadcaster out;
    private final SlidingWindowLimiter moveLimit, statusLimit;

    public RoomLiveController(PresenceService presence, RoomBroadcaster out, Clock clock) {
        this.presence = presence; this.out = out;
        this.moveLimit = new SlidingWindowLimiter(MOVES_PER_SECOND, Duration.ofSeconds(1), clock);
        this.statusLimit = new SlidingWindowLimiter(10, Duration.ofSeconds(10), clock);
    }

    public record Move(Double x, Double z, Double heading, Boolean moving) {}
    public record Status(String status) {}

    @MessageMapping("/rooms/{roomId}/move")
    public void move(@DestinationVariable UUID roomId, Move m, Principal p) {
        UUID me = UUID.fromString(p.getName());
        if (m == null || m.x() == null || m.z() == null || m.heading() == null) return;
        if (moveLimit.blocked(p.getName())) return;
        moveLimit.record(p.getName());
        if (presence.move(roomId, me, m.x(), m.z(), m.heading(), Boolean.TRUE.equals(m.moving())))
            out.publish(RoomEvent.of("player.position.updated", roomId, me, Map.of("x", m.x(), "z", m.z(), "heading", m.heading(), "moving", Boolean.TRUE.equals(m.moving()))));
    }

    @MessageMapping("/rooms/{roomId}/status")
    public void status(@DestinationVariable UUID roomId, Status s, Principal p) {
        UUID me = UUID.fromString(p.getName());
        if (s == null || s.status() == null || statusLimit.blocked(p.getName())) return;
        statusLimit.record(p.getName());
        if (presence.status(roomId, me, s.status())) out.publish(RoomEvent.of("player.status.updated", roomId, me, Map.of("status", s.status())));
    }
}
