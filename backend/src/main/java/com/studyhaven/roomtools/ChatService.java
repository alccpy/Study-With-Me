package com.studyhaven.roomtools;

import com.studyhaven.realtime.RoomBroadcaster;
import com.studyhaven.realtime.RoomEvent;
import com.studyhaven.security.SlidingWindowLimiter;
import com.studyhaven.social.PersonLookup;
import com.studyhaven.social.RoomAccess;
import com.studyhaven.web.ApiException;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Room chat: plain text up to 500 characters, only the newest 200 messages are kept. */
@Service
public class ChatService {
    public static final int KEEP = 200, MAX_LENGTH = 500;
    private final JdbcTemplate jdbc;
    private final RoomAccess access;
    private final PersonLookup people;
    private final RoomBroadcaster out;
    private final SlidingWindowLimiter limit;

    public ChatService(JdbcTemplate jdbc, RoomAccess access, PersonLookup people, RoomBroadcaster out, Clock clock) {
        this.jdbc = jdbc; this.access = access; this.people = people; this.out = out;
        this.limit = new SlidingWindowLimiter(8, Duration.ofSeconds(10), clock);
    }

    private RoomToolsDtos.MessageView map(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new RoomToolsDtos.MessageView((UUID) rs.getObject("id"), (UUID) rs.getObject("room_id"), people.byId((UUID) rs.getObject("sender_id")), rs.getString("message"), rs.getTimestamp("created_at").toInstant());
    }

    @Transactional(readOnly = true)
    public List<RoomToolsDtos.MessageView> recent(UUID room, UUID me) {
        access.requireMember(room, me);
        List<RoomToolsDtos.MessageView> l = new ArrayList<>(jdbc.query("SELECT id, room_id, sender_id, message, created_at FROM room_messages WHERE room_id = ? ORDER BY created_at DESC, id DESC LIMIT " + KEEP, (rs, i) -> map(rs), room));
        Collections.reverse(l);
        return l;
    }

    @Transactional
    public RoomToolsDtos.MessageView send(UUID room, UUID me, String raw) {
        access.requireMember(room, me);
        String text = raw.strip();
        if (text.isEmpty()) throw ApiException.badRequest("message", "Write a message first.");
        if (text.length() > MAX_LENGTH) throw ApiException.badRequest("message", "Messages can be up to " + MAX_LENGTH + " characters.");
        if (limit.blocked(me.toString())) throw ApiException.tooMany(10);
        limit.record(me.toString());
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO room_messages (id, room_id, sender_id, message) VALUES (?, ?, ?, ?)", id, room, me, text);
        jdbc.update("DELETE FROM room_messages WHERE room_id = ? AND id NOT IN (SELECT id FROM room_messages WHERE room_id = ? ORDER BY created_at DESC, id DESC LIMIT " + KEEP + ")", room, room);
        RoomToolsDtos.MessageView v = jdbc.query("SELECT id, room_id, sender_id, message, created_at FROM room_messages WHERE id = ?", (rs, i) -> map(rs), id).get(0);
        out.publish(RoomEvent.of("chat.message", room, me, Map.of("action", "created", "message", v)));
        return v;
    }

    /** The host can remove any message; anyone can remove their own. */
    @Transactional
    public void delete(UUID room, UUID me, UUID id) {
        access.requireMember(room, me);
        UUID sender = jdbc.query("SELECT sender_id FROM room_messages WHERE id = ? AND room_id = ?", (rs, i) -> (UUID) rs.getObject("sender_id"), id, room).stream().findFirst().orElseThrow(() -> ApiException.notFound("Message not found."));
        if (!sender.equals(me) && !access.isHost(room, me)) throw ApiException.forbidden("Only the host or the sender can delete a message.");
        jdbc.update("DELETE FROM room_messages WHERE id = ?", id);
        out.publish(RoomEvent.of("chat.message", room, me, Map.of("action", "deleted", "id", id)));
    }
}
