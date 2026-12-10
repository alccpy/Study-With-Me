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
    /** You may pet someone's cat from this far away (the cat is drawn about 2.6 away at most when the app lets you pet; a little slack for lag). */
    public static final double PET_REACH = 3.4;
    private final SlidingWindowLimiter moveLimit, statusLimit, catLimit, petLimit;

    public RoomLiveController(PresenceService presence, RoomBroadcaster out, Clock clock) {
        this.presence = presence; this.out = out;
        this.moveLimit = new SlidingWindowLimiter(MOVES_PER_SECOND, Duration.ofSeconds(1), clock);
        this.statusLimit = new SlidingWindowLimiter(10, Duration.ofSeconds(10), clock);
        this.catLimit = new SlidingWindowLimiter(10, Duration.ofSeconds(1), clock);
        this.petLimit = new SlidingWindowLimiter(3, Duration.ofSeconds(5), clock);
    }

    public record Move(Double x, Double z, Double heading, Boolean moving) {}
    public record Status(String status) {}
    public record CatMsg(Integer variantId, String name, Double x, Double z, Double heading, String state) {}
    public record Pet(UUID ownerId) {}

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

    /** Your cat as the others see it. Only the owner can send this, and only for their own cat. */
    @MessageMapping("/rooms/{roomId}/cat")
    public void cat(@DestinationVariable UUID roomId, CatMsg c, Principal p) {
        UUID me = UUID.fromString(p.getName());
        if (c == null || c.variantId() == null || c.x() == null || c.z() == null || c.heading() == null || catLimit.blocked(p.getName())) return;
        catLimit.record(p.getName());
        PresenceService.Cat saved = presence.cat(roomId, me, c.variantId(), c.name(), c.x(), c.z(), c.heading(), c.state());
        if (saved != null) out.publish(RoomEvent.of("cat.state.updated", roomId, me, Map.of("variantId", saved.variantId(), "name", saved.name(), "x", saved.x(), "z", saved.z(), "heading", saved.heading(), "state", saved.state())));
    }

    /** Petting someone else's cat: you must both be in the room, and close to the cat. The owner's app plays the pet. */
    @MessageMapping("/rooms/{roomId}/cat/pet")
    public void pet(@DestinationVariable UUID roomId, Pet m, Principal p) {
        UUID me = UUID.fromString(p.getName());
        if (m == null || m.ownerId() == null || m.ownerId().equals(me)) return;
        PresenceService.Player mine = presence.get(roomId, me), owner = presence.get(roomId, m.ownerId());
        if (mine == null || owner == null || owner.cat() == null) return;
        if (Math.hypot(mine.x() - owner.cat().x(), mine.z() - owner.cat().z()) > PET_REACH) return;
        synchronized (petLimit) {   // messages are handled on several threads: check and count together
            if (petLimit.blocked(p.getName())) return;
            petLimit.record(p.getName());
        }
        out.publish(RoomEvent.of("cat.interaction.started", roomId, me, Map.of("kind", "pet", "ownerId", m.ownerId(), "byId", me)));
    }
}
