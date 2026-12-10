package com.studyhaven.realtime;

import java.security.Principal;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;
import org.springframework.web.socket.messaging.SessionSubscribeEvent;
import org.springframework.web.socket.messaging.SessionUnsubscribeEvent;

/** Turns subscribing to, and leaving, a room's topic into entering and leaving the live room. */
@Component
public class PresenceEvents {
    private final PresenceService presence;
    private final RoomBroadcaster out;
    private final org.springframework.context.ApplicationEventPublisher events;
    /** session id + subscription id -> room, so an UNSUBSCRIBE or a dropped connection can be matched to a room */
    private final Map<String, UUID> subscriptions = new ConcurrentHashMap<>();

    public PresenceEvents(PresenceService presence, RoomBroadcaster out, org.springframework.context.ApplicationEventPublisher events) { this.presence = presence; this.out = out; this.events = events; }

    @EventListener
    public void subscribed(SessionSubscribeEvent e) {
        StompHeaderAccessor acc = StompHeaderAccessor.wrap(e.getMessage());
        Principal p = acc.getUser();
        if (p == null || acc.getDestination() == null) return;
        Matcher m = StompAuthInterceptor.ROOM_TOPIC.matcher(acc.getDestination());
        if (!m.matches()) return;
        UUID room = UUID.fromString(m.group(1)), me = UUID.fromString(p.getName());
        String key = acc.getSessionId() + "/" + acc.getSubscriptionId();
        subscriptions.put(key, room);
        boolean first = presence.enter(room, me, key);
        if (first) { out.publish(RoomEvent.of("player.entered", room, me, PresenceService.describe(presence.get(room, me)))); events.publishEvent(new PresenceChanged(room, me, true)); }
        out.toUser(me, RoomEvent.of("room.state", room, me, Map.of("players", presence.snapshot(room))));
    }

    @EventListener
    public void unsubscribed(SessionUnsubscribeEvent e) {
        StompHeaderAccessor acc = StompHeaderAccessor.wrap(e.getMessage());
        release(acc.getSessionId() + "/" + acc.getSubscriptionId(), acc.getUser());
    }

    @EventListener
    public void disconnected(SessionDisconnectEvent e) {
        String prefix = e.getSessionId() + "/";
        Principal p = e.getUser();
        for (String key : Set.copyOf(subscriptions.keySet())) if (key.startsWith(prefix)) release(key, p);
    }

    private void release(String key, Principal p) {
        UUID room = subscriptions.remove(key);
        if (room == null || p == null) return;
        UUID me = UUID.fromString(p.getName());
        if (presence.leave(room, me, key)) { out.publish(RoomEvent.of("player.left", room, me, Map.of())); events.publishEvent(new PresenceChanged(room, me, false)); }
    }
}
