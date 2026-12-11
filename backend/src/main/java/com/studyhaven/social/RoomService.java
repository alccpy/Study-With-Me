package com.studyhaven.social;

import com.studyhaven.realtime.RoomBroadcaster;
import com.studyhaven.security.SlidingWindowLimiter;
import com.studyhaven.web.ApiException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RoomService {
    public static final int MAX_JOINED_ROOMS = 5, MAX_LISTED = 100;
    static final Duration INVITE_LIFETIME = Duration.ofHours(24);
    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // no 0/O/1/I
    private final SecureRandom random = new SecureRandom();
    private final JdbcTemplate jdbc;
    private final PersonLookup people;
    private final FriendService friends;
    private final Clock clock;
    private final SlidingWindowLimiter codeTries;
    private final RoomBroadcaster live;
    private final com.studyhaven.furniture.FurnitureService furniture;

    public RoomService(JdbcTemplate jdbc, PersonLookup people, FriendService friends, Clock clock, RoomBroadcaster live, com.studyhaven.furniture.FurnitureService furniture) {
        this.furniture = furniture;
        this.live = live; this.jdbc = jdbc; this.people = people; this.friends = friends; this.clock = clock;
        this.codeTries = new SlidingWindowLimiter(10, Duration.ofMinutes(10), clock);
    }

    private String code(int len) { StringBuilder b = new StringBuilder(); for (int i = 0; i < len; i++) b.append(ALPHABET.charAt(random.nextInt(ALPHABET.length()))); return b.toString(); }
    private int count(String sql, Object... args) { Integer n = jdbc.queryForObject(sql, Integer.class, args); return n == null ? 0 : n; }

    private record Row(UUID id, UUID ownerId, String name, String type, String code, int max, String status, String theme) {}
    private Row room(UUID id, boolean lock) {
        return jdbc.query("SELECT id, owner_id, room_name, room_type, room_code, maximum_members, room_status, room_theme FROM study_rooms WHERE id = ?" + (lock ? " FOR UPDATE" : ""),
            (rs, i) -> new Row(rs.getObject("id", UUID.class), rs.getObject("owner_id", UUID.class), rs.getString("room_name"), rs.getString("room_type"), rs.getString("room_code"), rs.getInt("maximum_members"), rs.getString("room_status"), rs.getString("room_theme")), id)
            .stream().findFirst().orElse(null);
    }
    private boolean isMember(UUID roomId, UUID user) { return count("SELECT count(*) FROM room_members WHERE room_id = ? AND user_id = ?", roomId, user) > 0; }

    private SocialDtos.RoomView view(Row r, UUID me) {
        int members = count("SELECT count(*) FROM room_members WHERE room_id = ?", r.id());
        boolean member = isMember(r.id(), me);
        boolean host = member && count("SELECT count(*) FROM room_members WHERE room_id = ? AND user_id = ? AND role = 'host'", r.id(), me) > 0;
        List<SocialDtos.Member> list = member ? new ArrayList<>() : null;
        if (member) {
            jdbc.query("SELECT user_id, role, joined_at FROM room_members WHERE room_id = ? ORDER BY joined_at, id", rs -> {
                SocialDtos.Person p = people.byId(rs.getObject("user_id", UUID.class));
                if (p != null) list.add(new SocialDtos.Member(p, rs.getString("role"), rs.getTimestamp("joined_at").toInstant()));
            }, r.id());
        }
        return new SocialDtos.RoomView(r.id(), r.name(), r.type(), r.status(), r.max(), members, member, host, member ? r.code() : null, list, r.theme());
    }

    @Transactional
    public SocialDtos.RoomView create(UUID me, SocialDtos.CreateRoom b) {
        String name = b.name().trim();
        if (name.isEmpty()) throw ApiException.badRequest("name", "Give the room a name.");
        if (count("SELECT count(*) FROM room_members m JOIN study_rooms r ON r.id = m.room_id WHERE m.user_id = ? AND r.room_status = 'open'", me) >= MAX_JOINED_ROOMS)
            throw ApiException.conflict("LIMIT_REACHED", "You can be in at most " + MAX_JOINED_ROOMS + " rooms. Leave one first.");
        UUID id = UUID.randomUUID();
        for (int attempt = 0; ; attempt++) {
            try {
                jdbc.update("INSERT INTO study_rooms (id, owner_id, room_name, room_type, room_code, maximum_members, room_theme) VALUES (?, ?, ?, ?, ?, ?, ?)", id, me, name, b.type(), code(8), b.maximumMembers() == null ? 8 : b.maximumMembers(), b.theme() == null ? "study" : b.theme());
                break;
            } catch (DuplicateKeyException e) { if (attempt > 5) throw e; }   // the (rare) room code collision: draw another
        }
        jdbc.update("INSERT INTO room_members (id, room_id, user_id, role) VALUES (?, ?, ?, 'host')", UUID.randomUUID(), id, me);
        return view(room(id, false), me);
    }

    /** Open public rooms, plus every open room you are in (including private ones). */
    @Transactional(readOnly = true)
    public List<SocialDtos.RoomView> list(UUID me) {
        List<UUID> ids = jdbc.query("SELECT r.id FROM study_rooms r WHERE r.room_status = 'open' AND (r.room_type = 'public' OR EXISTS (SELECT 1 FROM room_members m WHERE m.room_id = r.id AND m.user_id = ?)) ORDER BY r.created_at DESC LIMIT " + MAX_LISTED,
            (rs, i) -> rs.getObject("id", UUID.class), me);
        List<SocialDtos.RoomView> out = new ArrayList<>();
        for (UUID id : ids) out.add(view(room(id, false), me));
        return out;
    }

    @Transactional(readOnly = true)
    public SocialDtos.RoomView get(UUID me, UUID id) {
        Row r = room(id, false);
        if (r == null || !r.status().equals("open") || (r.type().equals("private") && !isMember(id, me))) throw ApiException.notFound("Room not found.");
        return view(r, me);
    }

    private boolean hasInvitation(UUID roomId, UUID me) {
        return count("SELECT count(*) FROM room_invitations WHERE room_id = ? AND invitee_id = ? AND status = 'pending' AND expires_at > ?", roomId, me, Timestamp.from(clock.instant())) > 0;
    }

    /** Adds the member inside the room's lock so two people cannot take the last seat. */
    private void admit(Row r, UUID me) {
        if (count("SELECT count(*) FROM room_members m JOIN study_rooms x ON x.id = m.room_id WHERE m.user_id = ? AND x.room_status = 'open'", me) >= MAX_JOINED_ROOMS)
            throw ApiException.conflict("LIMIT_REACHED", "You can be in at most " + MAX_JOINED_ROOMS + " rooms. Leave one first.");
        if (count("SELECT count(*) FROM room_members WHERE room_id = ?", r.id()) >= r.max()) throw ApiException.conflict("ROOM_FULL", "This room is full.");
        jdbc.update("INSERT INTO room_members (id, room_id, user_id, role) VALUES (?, ?, ?, 'member')", UUID.randomUUID(), r.id(), me);
        jdbc.update("UPDATE room_invitations SET status = 'accepted' WHERE room_id = ? AND invitee_id = ? AND status = 'pending'", r.id(), me);
        live.memberJoined(r.id(), people.byId(me));
    }

    /** Public rooms need nothing. A private room needs its code or an unexpired invitation; otherwise it is "not found". */
    @Transactional
    public SocialDtos.RoomView join(UUID me, UUID id, String code) {
        Row r = room(id, true);
        if (r == null || !r.status().equals("open")) throw ApiException.notFound("Room not found.");
        if (isMember(id, me)) return view(r, me);
        boolean allowed = r.type().equals("public") || (code != null && code.trim().toUpperCase(Locale.ROOT).equals(r.code())) || hasInvitation(id, me);
        if (!allowed) throw ApiException.notFound("Room not found.");
        admit(r, me);
        return view(r, me);
    }

    /** Joins with a room code, or with an invitation code that was sent to you. */
    @Transactional
    public SocialDtos.RoomView joinByCode(UUID me, String raw) {
        if (codeTries.blocked(me.toString())) throw ApiException.tooMany(600);
        codeTries.record(me.toString());
        String code = raw.trim().toUpperCase(Locale.ROOT);
        UUID roomId = jdbc.query("SELECT id FROM study_rooms WHERE room_code = ? AND room_status = 'open'", (rs, i) -> rs.getObject("id", UUID.class), code).stream().findFirst().orElse(null);
        if (roomId == null) roomId = jdbc.query("SELECT room_id FROM room_invitations WHERE invitation_code = ? AND invitee_id = ? AND status = 'pending' AND expires_at > ?",
            (rs, i) -> rs.getObject("room_id", UUID.class), code, me, Timestamp.from(clock.instant())).stream().findFirst().orElse(null);
        if (roomId == null) throw new ApiException(org.springframework.http.HttpStatus.NOT_FOUND, "INVALID_CODE", "That code is not valid, or it has expired.");
        Row r = room(roomId, true);
        if (r == null || !r.status().equals("open")) throw ApiException.notFound("Room not found.");
        if (isMember(roomId, me)) return view(r, me);
        admit(r, me);
        return view(r, me);
    }

    /** Leaving as host passes hosting to the member who has been there longest; the last one out closes the room. */
    @Transactional
    public void leave(UUID me, UUID id) {
        Row r = room(id, true);
        if (r == null || !isMember(id, me)) throw ApiException.notFound("Room not found.");
        boolean wasHost = count("SELECT count(*) FROM room_members WHERE room_id = ? AND user_id = ? AND role = 'host'", id, me) > 0;
        jdbc.update("DELETE FROM room_members WHERE room_id = ? AND user_id = ?", id, me);
        jdbc.update("UPDATE tasks SET assigned_to = NULL WHERE room_id = ? AND assigned_to = ?", id, me);   // their assignments go back to "nobody"
        live.memberLeft(id, me);
        furniture.clearHostFurniture(id, me);   // what the leaver placed goes back to their inventory
        if (count("SELECT count(*) FROM room_members WHERE room_id = ?", id) == 0) {
            jdbc.update("UPDATE study_rooms SET room_status = 'closed', updated_at = now() WHERE id = ?", id);
            jdbc.update("UPDATE room_invitations SET status = 'declined' WHERE room_id = ? AND status = 'pending'", id);
        } else if (wasHost) {
            jdbc.update("UPDATE room_members SET role = 'host' WHERE id = (SELECT id FROM room_members WHERE room_id = ? ORDER BY joined_at, id LIMIT 1)", id);
            jdbc.update("UPDATE study_rooms SET owner_id = (SELECT user_id FROM room_members WHERE room_id = ? AND role = 'host'), updated_at = now() WHERE id = ?", id, id);
        }
    }

    /** Any member may invite one of their friends. */
    @Transactional
    public SocialDtos.InvitationView invite(UUID me, UUID roomId, String username) {
        Row r = room(roomId, true);
        if (r == null || !r.status().equals("open") || !isMember(roomId, me)) throw ApiException.notFound("Room not found.");
        SocialDtos.Person other = people.byUsername(username.trim());
        if (other == null) throw ApiException.notFound("No user with that username.");
        if (!friends.areFriends(me, other.id())) throw ApiException.conflict("NOT_FRIENDS", "You can only invite your friends.");
        if (isMember(roomId, other.id())) throw ApiException.conflict("ALREADY_MEMBER", "That user is already in the room.");
        Timestamp now = Timestamp.from(clock.instant());
        jdbc.update("DELETE FROM room_invitations WHERE room_id = ? AND invitee_id = ? AND status = 'pending' AND expires_at <= ?", roomId, other.id(), now);
        if (count("SELECT count(*) FROM room_invitations WHERE room_id = ? AND invitee_id = ? AND status = 'pending'", roomId, other.id()) > 0) throw ApiException.conflict("INVITE_EXISTS", "That user already has an invitation to this room.");
        UUID id = UUID.randomUUID();
        Instant expires = clock.instant().plus(INVITE_LIFETIME);
        jdbc.update("INSERT INTO room_invitations (id, room_id, inviter_id, invitee_id, invitation_code, expires_at) VALUES (?, ?, ?, ?, ?, ?)", id, roomId, me, other.id(), code(12), Timestamp.from(expires));
        return new SocialDtos.InvitationView(id, roomId, r.name(), people.byId(me), expires);
    }

    @Transactional(readOnly = true)
    public List<SocialDtos.InvitationView> invitations(UUID me) {
        List<SocialDtos.InvitationView> out = new ArrayList<>();
        jdbc.query("SELECT i.id, i.room_id, r.room_name, i.inviter_id, i.expires_at FROM room_invitations i JOIN study_rooms r ON r.id = i.room_id WHERE i.invitee_id = ? AND i.status = 'pending' AND i.expires_at > ? AND r.room_status = 'open' ORDER BY i.created_at DESC",
            rs -> {
                SocialDtos.Person from = people.byId(rs.getObject("inviter_id", UUID.class));
                if (from != null) out.add(new SocialDtos.InvitationView(rs.getObject("id", UUID.class), rs.getObject("room_id", UUID.class), rs.getString("room_name"), from, rs.getTimestamp("expires_at").toInstant()));
            }, me, Timestamp.from(clock.instant()));
        return out;
    }

    /** Accepting joins the room (409 ROOM_FULL leaves the invitation pending); declining just closes it. */
    @Transactional
    public SocialDtos.RoomView answer(UUID me, UUID invitationId, String action) {
        UUID roomId = jdbc.query("SELECT room_id FROM room_invitations WHERE id = ? AND invitee_id = ? AND status = 'pending' AND expires_at > ?",
            (rs, i) -> rs.getObject("room_id", UUID.class), invitationId, me, Timestamp.from(clock.instant())).stream().findFirst().orElse(null);
        if (roomId == null) throw new ApiException(org.springframework.http.HttpStatus.NOT_FOUND, "NOT_FOUND", "That invitation is not valid, or it has expired.");
        if (action.equals("decline")) { jdbc.update("UPDATE room_invitations SET status = 'declined' WHERE id = ?", invitationId); return null; }
        Row r = room(roomId, true);
        if (r == null || !r.status().equals("open")) throw ApiException.notFound("Room not found.");
        if (!isMember(roomId, me)) admit(r, me);
        jdbc.update("UPDATE room_invitations SET status = 'accepted' WHERE id = ?", invitationId);
        return view(r, me);
    }
}
