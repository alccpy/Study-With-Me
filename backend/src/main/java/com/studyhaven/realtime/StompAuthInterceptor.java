package com.studyhaven.realtime;

import java.security.Principal;
import java.time.Clock;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessagingException;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.stereotype.Component;

/**
 * The only door into the real-time channel. CONNECT must carry a valid access token; after that every frame is checked:
 * the token must not have expired, a subscription must be to one of the allowed destinations and (for a room) by a member of that room,
 * and a message may only be sent to a room's move/status destination by someone who is in that room.
 */
@Component
public class StompAuthInterceptor implements ChannelInterceptor {
    static final Pattern ROOM_TOPIC = Pattern.compile("^/topic/rooms/([0-9a-fA-F-]{36})$");
    static final Pattern ROOM_SEND = Pattern.compile("^/app/rooms/([0-9a-fA-F-]{36})/(move|status|cat|cat/pet)$");
    private static final String EXPIRES = "tokenExpiresAt";
    private final JwtDecoder decoder;
    private final JdbcTemplate jdbc;
    private final PresenceService presence;
    private final Clock clock;

    public StompAuthInterceptor(JwtDecoder decoder, JdbcTemplate jdbc, PresenceService presence, Clock clock) { this.decoder = decoder; this.jdbc = jdbc; this.presence = presence; this.clock = clock; }

    static final class Denied extends MessagingException { Denied(String m) { super(m); } }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor acc = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (acc == null || acc.getCommand() == null) return message;       // heartbeats and internal messages
        StompCommand cmd = acc.getCommand();
        if (cmd == StompCommand.CONNECT || cmd == StompCommand.STOMP) {
            String h = acc.getFirstNativeHeader("Authorization");
            if (h == null || !h.startsWith("Bearer ")) throw new Denied("Sign in first.");
            Jwt jwt;
            try { jwt = decoder.decode(h.substring(7)); } catch (JwtException e) { throw new Denied("Your session is not valid."); }
            UUID id;
            try { id = UUID.fromString(jwt.getSubject()); } catch (RuntimeException e) { throw new Denied("Your session is not valid."); }
            Integer ok = jdbc.queryForObject("SELECT count(*) FROM users WHERE id = ? AND email_verified", Integer.class, id);
            if (ok == null || ok == 0) throw new Denied("Your session is not valid.");
            acc.setUser(new UserPrincipal(id.toString()));
            Map<String, Object> attrs = acc.getSessionAttributes();
            if (attrs != null) attrs.put(EXPIRES, jwt.getExpiresAt().toEpochMilli());
            return message;
        }
        if (cmd == StompCommand.DISCONNECT || cmd == StompCommand.UNSUBSCRIBE) return message;
        Principal p = acc.getUser();
        Map<String, Object> attrs = acc.getSessionAttributes();
        Object exp = attrs == null ? null : attrs.get(EXPIRES);
        if (p == null || exp == null) throw new Denied("Sign in first.");
        if (clock.millis() >= (Long) exp) throw new Denied("Your session expired. Reconnect.");   // the client reconnects with a fresh token
        UUID me = UUID.fromString(p.getName());
        String dest = acc.getDestination();
        if (cmd == StompCommand.SUBSCRIBE) {
            if ("/user/queue/notifications".equals(dest)) return message;
            Matcher m = dest == null ? null : ROOM_TOPIC.matcher(dest);
            if (m == null || !m.matches()) throw new Denied("That destination is not available.");
            UUID room = UUID.fromString(m.group(1));
            Integer member = jdbc.queryForObject("SELECT count(*) FROM room_members m JOIN study_rooms r ON r.id = m.room_id WHERE m.room_id = ? AND m.user_id = ? AND r.room_status = 'open'", Integer.class, room, me);
            if (member == null || member == 0) throw new Denied("You are not in that room.");
            return message;
        }
        if (cmd == StompCommand.SEND) {
            Matcher m = dest == null ? null : ROOM_SEND.matcher(dest);
            if (m == null || !m.matches() || !presence.isPresent(UUID.fromString(m.group(1)), me)) throw new Denied("You are not in that room.");
            return message;
        }
        throw new Denied("That is not allowed.");
    }

    record UserPrincipal(String name) implements Principal { @Override public String getName() { return name; } }
}
