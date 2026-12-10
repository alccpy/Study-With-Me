package com.studyhaven.roomtools;

import com.studyhaven.realtime.RoomBroadcaster;
import com.studyhaven.realtime.RoomEvent;
import com.studyhaven.social.PersonLookup;
import com.studyhaven.social.RoomAccess;
import com.studyhaven.web.ApiException;
import java.sql.Timestamp;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Tasks shared by a room. Any member can add, edit, complete and assign them; the host (or whoever made a task) can delete it.
 * They are rows of the tasks table with scope 'room', so they never show in anyone's personal list.
 */
@Service
public class RoomTaskService {
    public static final int MAX_PER_ROOM = 100;
    private static final UUID CLEAR = new UUID(0, 0);
    private final JdbcTemplate jdbc;
    private final RoomAccess access;
    private final PersonLookup people;
    private final RoomBroadcaster out;

    public RoomTaskService(JdbcTemplate jdbc, RoomAccess access, PersonLookup people, RoomBroadcaster out) { this.jdbc = jdbc; this.access = access; this.people = people; this.out = out; }

    private static final String SELECT = "SELECT id, room_id, title, description, priority, status, user_id, assigned_to, created_at, completed_at FROM tasks WHERE scope = 'room' AND ";

    private RoomToolsDtos.TaskView map(java.sql.ResultSet rs) throws java.sql.SQLException {
        UUID assigned = (UUID) rs.getObject("assigned_to");
        Timestamp done = rs.getTimestamp("completed_at");
        return new RoomToolsDtos.TaskView((UUID) rs.getObject("id"), (UUID) rs.getObject("room_id"), rs.getString("title"), rs.getString("description"), rs.getString("priority"), rs.getString("status"),
            people.byId((UUID) rs.getObject("user_id")), assigned == null ? null : people.byId(assigned), rs.getTimestamp("created_at").toInstant(), done == null ? null : done.toInstant());
    }
    private RoomToolsDtos.TaskView one(UUID room, UUID id) {
        return jdbc.query(SELECT + "room_id = ? AND id = ?", (rs, i) -> map(rs), room, id).stream().findFirst().orElseThrow(() -> ApiException.notFound("Task not found."));
    }
    private void announce(UUID room, UUID me, String action, Object payload) { out.publish(RoomEvent.of("task.updated", room, me, Map.of("action", action, "task", payload))); }

    @Transactional(readOnly = true)
    public List<RoomToolsDtos.TaskView> list(UUID room, UUID me) {
        access.requireMember(room, me);
        return jdbc.query(SELECT + "room_id = ? ORDER BY created_at DESC", (rs, i) -> map(rs), room);
    }

    private void requireAssignable(UUID room, UUID who) {
        if (who != null && !CLEAR.equals(who) && !access.isMember(room, who)) throw ApiException.badRequest("assignedTo", "You can only assign a task to someone in the room.");
    }

    @Transactional
    public RoomToolsDtos.TaskView create(UUID room, UUID me, RoomToolsDtos.CreateTask r) {
        access.requireMember(room, me);
        String title = r.title().trim();
        if (title.isEmpty()) throw ApiException.badRequest("title", "Give the task a title.");
        requireAssignable(room, r.assignedTo());
        Integer n = jdbc.queryForObject("SELECT count(*) FROM tasks WHERE room_id = ?", Integer.class, room);
        if (n != null && n >= MAX_PER_ROOM) throw ApiException.conflict("TASK_LIMIT", "A room can have up to " + MAX_PER_ROOM + " tasks.");
        UUID id = r.id() == null ? UUID.randomUUID() : r.id();
        if (r.id() != null) {
            Integer exists = jdbc.queryForObject("SELECT count(*) FROM tasks WHERE id = ?", Integer.class, id);
            if (exists != null && exists > 0) {
                Integer here = jdbc.queryForObject("SELECT count(*) FROM tasks WHERE id = ? AND room_id = ? AND user_id = ?", Integer.class, id, room, me);
                if (here != null && here > 0) return one(room, id);
                throw ApiException.conflict("ID_TAKEN", "That id is already in use.");
            }
        }
        jdbc.update("INSERT INTO tasks (id, user_id, title, description, priority, status, scope, room_id, assigned_to) VALUES (?, ?, ?, ?, ?, 'todo', 'room', ?, ?)",
            id, me, title, r.description() == null ? "" : r.description().trim(), r.priority() == null ? "medium" : r.priority(), room, r.assignedTo() == null || CLEAR.equals(r.assignedTo()) ? null : r.assignedTo());
        RoomToolsDtos.TaskView v = one(room, id);
        announce(room, me, "created", v);
        return v;
    }

    @Transactional
    public RoomToolsDtos.TaskView update(UUID room, UUID me, UUID id, RoomToolsDtos.UpdateTask r) {
        access.requireMember(room, me);
        RoomToolsDtos.TaskView cur = one(room, id);
        requireAssignable(room, r.assignedTo());
        String title = r.title() == null ? cur.title() : r.title().trim();
        if (title.isEmpty()) throw ApiException.badRequest("title", "Give the task a title.");
        String status = r.status() == null ? cur.status() : r.status();
        UUID assigned = r.assignedTo() == null ? (cur.assignedTo() == null ? null : cur.assignedTo().id()) : CLEAR.equals(r.assignedTo()) ? null : r.assignedTo();
        Timestamp completed = status.equals("done") ? Timestamp.from(cur.completedAt() != null ? cur.completedAt() : java.time.Instant.now()) : null;
        jdbc.update("UPDATE tasks SET title = ?, description = ?, priority = ?, status = ?, assigned_to = ?, completed_at = ?, updated_at = now() WHERE id = ? AND room_id = ?",
            title, r.description() == null ? cur.description() : r.description().trim(), r.priority() == null ? cur.priority() : r.priority(), status, assigned, completed, id, room);
        RoomToolsDtos.TaskView v = one(room, id);
        announce(room, me, "updated", v);
        return v;
    }

    @Transactional
    public RoomToolsDtos.TaskView complete(UUID room, UUID me, UUID id) { return update(room, me, id, new RoomToolsDtos.UpdateTask(null, null, null, "done", null)); }

    @Transactional
    public void delete(UUID room, UUID me, UUID id) {
        access.requireMember(room, me);
        RoomToolsDtos.TaskView cur = one(room, id);
        if (!access.isHost(room, me) && !cur.createdBy().id().equals(me)) throw ApiException.forbidden("Only the host or the person who made a task can delete it.");
        jdbc.update("DELETE FROM tasks WHERE id = ? AND room_id = ?", id, room);
        announce(room, me, "deleted", Map.of("id", id));
    }
}
