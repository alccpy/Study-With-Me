package com.studyhaven.social;

import com.studyhaven.web.ApiException;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** The one place that decides "are you in this room?" for room tools. Anyone else gets "not found". */
@Component
public class RoomAccess {
    private final JdbcTemplate jdbc;
    public RoomAccess(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public void requireMember(UUID roomId, UUID userId) {
        Integer n = jdbc.queryForObject("SELECT count(*) FROM room_members m JOIN study_rooms r ON r.id = m.room_id WHERE m.room_id = ? AND m.user_id = ? AND r.room_status = 'open'", Integer.class, roomId, userId);
        if (n == null || n == 0) throw ApiException.notFound("Room not found.");
    }
    public boolean isHost(UUID roomId, UUID userId) {
        Integer n = jdbc.queryForObject("SELECT count(*) FROM room_members WHERE room_id = ? AND user_id = ? AND role = 'host'", Integer.class, roomId, userId);
        return n != null && n > 0;
    }
    public boolean isMember(UUID roomId, UUID userId) {
        Integer n = jdbc.queryForObject("SELECT count(*) FROM room_members WHERE room_id = ? AND user_id = ?", Integer.class, roomId, userId);
        return n != null && n > 0;
    }
}
