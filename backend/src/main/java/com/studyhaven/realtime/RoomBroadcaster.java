package com.studyhaven.realtime;

import com.studyhaven.social.SocialDtos;
import java.util.Map;
import java.util.UUID;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Publishes room events. Events caused by a database change are sent only after that change has been committed. */
@Component
public class RoomBroadcaster {
    private final SimpMessagingTemplate out;
    private final PresenceService presence;
    private final org.springframework.context.ApplicationEventPublisher events;
    public RoomBroadcaster(SimpMessagingTemplate out, PresenceService presence, org.springframework.context.ApplicationEventPublisher events) { this.out = out; this.presence = presence; this.events = events; }

    public static String topic(UUID roomId) { return "/topic/rooms/" + roomId; }
    public void publish(RoomEvent e) { out.convertAndSend(topic(e.roomId()), e); }
    public void toUser(UUID userId, RoomEvent e) { out.convertAndSendToUser(userId.toString(), "/queue/notifications", e); }

    private void afterCommit(Runnable r) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() { @Override public void afterCommit() { r.run(); } });
        } else r.run();
    }

    public void memberJoined(UUID roomId, SocialDtos.Person person) { afterCommit(() -> publish(RoomEvent.of("room.member.joined", roomId, person.id(), Map.of("person", person)))); }

    /** The person left the room (or it closed): tell the others and take them out of the live room. */
    public void memberLeft(UUID roomId, UUID userId) {
        afterCommit(() -> {
            boolean wasHere = presence.evict(roomId, userId);
            publish(RoomEvent.of("room.member.left", roomId, userId, Map.of("userId", userId)));
            if (wasHere) { publish(RoomEvent.of("player.left", roomId, userId, Map.of())); events.publishEvent(new PresenceChanged(roomId, userId, false)); }
            toUser(userId, RoomEvent.of("room.removed", roomId, userId, Map.of()));
        });
    }
}
