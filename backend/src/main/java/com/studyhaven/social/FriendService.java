package com.studyhaven.social;

import com.studyhaven.security.SlidingWindowLimiter;
import com.studyhaven.web.ApiException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class FriendService {
    public static final int MAX_FRIENDS = 200, MAX_OUTGOING = 50;
    private final JdbcTemplate jdbc;
    private final PersonLookup people;
    private final SlidingWindowLimiter requestsPerUser;

    public FriendService(JdbcTemplate jdbc, PersonLookup people, Clock clock) {
        this.jdbc = jdbc; this.people = people;
        this.requestsPerUser = new SlidingWindowLimiter(20, Duration.ofHours(1), clock);
    }

    @Transactional(readOnly = true)
    public SocialDtos.FriendList list(UUID me) {
        List<SocialDtos.Friend> friends = new ArrayList<>();
        List<SocialDtos.Request> in = new ArrayList<>(), out = new ArrayList<>();
        jdbc.query("SELECT id, requester_id, addressee_id, status, created_at, updated_at FROM friendships WHERE requester_id = ? OR addressee_id = ? ORDER BY created_at", rs -> {
            UUID req = rs.getObject("requester_id", UUID.class), add = rs.getObject("addressee_id", UUID.class);
            UUID other = req.equals(me) ? add : req;
            SocialDtos.Person p = people.byId(other);
            if (p == null) return;
            if (rs.getString("status").equals("accepted")) friends.add(new SocialDtos.Friend(p, rs.getTimestamp("updated_at").toInstant()));
            else (req.equals(me) ? out : in).add(new SocialDtos.Request(rs.getObject("id", UUID.class), p, rs.getTimestamp("created_at").toInstant()));
        }, me, me);
        friends.sort((a, b) -> a.person().username().compareToIgnoreCase(b.person().username()));
        return new SocialDtos.FriendList(friends, in, out);
    }

    /** Sends a request by exact username. If that person already asked you, the two requests meet and you become friends. */
    @Transactional
    public SocialDtos.RequestResult request(UUID me, String username) {
        if (requestsPerUser.blocked(me.toString())) throw ApiException.tooMany(3600);
        requestsPerUser.record(me.toString());
        SocialDtos.Person other = people.byUsername(username.trim());
        if (other == null) throw ApiException.notFound("No user with that username.");
        if (other.id().equals(me)) throw ApiException.badRequest("username", "You cannot add yourself.");
        var existing = jdbc.query("SELECT id, requester_id, status FROM friendships WHERE LEAST(requester_id, addressee_id) = LEAST(?, ?) AND GREATEST(requester_id, addressee_id) = GREATEST(?, ?)",
            (rs, i) -> new Object[] {rs.getObject("id", UUID.class), rs.getObject("requester_id", UUID.class), rs.getString("status")}, me, other.id(), me, other.id());
        if (!existing.isEmpty()) {
            Object[] e = existing.get(0);
            if ("accepted".equals(e[2])) throw ApiException.conflict("ALREADY_FRIENDS", "You are already friends.");
            if (e[1].equals(me)) throw ApiException.conflict("REQUEST_EXISTS", "You already sent a request to that user.");
            accept(me, (UUID) e[0]);
            return new SocialDtos.RequestResult("accepted", other);
        }
        if (count("SELECT count(*) FROM friendships WHERE requester_id = ? AND status = 'pending'", me) >= MAX_OUTGOING) throw ApiException.conflict("LIMIT_REACHED", "You have too many pending requests.");
        if (count("SELECT count(*) FROM friendships WHERE (requester_id = ? OR addressee_id = ?) AND status = 'accepted'", me, me) >= MAX_FRIENDS) throw ApiException.conflict("LIMIT_REACHED", "Your friend list is full.");
        jdbc.update("INSERT INTO friendships (id, requester_id, addressee_id) VALUES (?, ?, ?)", UUID.randomUUID(), me, other.id());
        return new SocialDtos.RequestResult("pending", other);
    }

    private int count(String sql, Object... args) { Integer n = jdbc.queryForObject(sql, Integer.class, args); return n == null ? 0 : n; }

    private void accept(UUID me, UUID requestId) {
        if (count("SELECT count(*) FROM friendships WHERE (requester_id = ? OR addressee_id = ?) AND status = 'accepted'", me, me) >= MAX_FRIENDS) throw ApiException.conflict("LIMIT_REACHED", "Your friend list is full.");
        jdbc.update("UPDATE friendships SET status = 'accepted', updated_at = now() WHERE id = ?", requestId);
    }

    /** Only the person who was asked can answer. Declining removes the request, so nothing tells the sender it was declined. */
    @Transactional
    public void answer(UUID me, UUID requestId, String action) {
        Integer ok = jdbc.queryForObject("SELECT count(*) FROM friendships WHERE id = ? AND addressee_id = ? AND status = 'pending'", Integer.class, requestId, me);
        if (ok == null || ok == 0) throw ApiException.notFound("Request not found.");
        if (action.equals("accept")) accept(me, requestId);
        else jdbc.update("DELETE FROM friendships WHERE id = ?", requestId);
    }

    /** Removes a friend, or cancels a request you sent to that user. */
    @Transactional
    public void remove(UUID me, UUID otherId) {
        int n = jdbc.update("DELETE FROM friendships WHERE (status = 'accepted' AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))) OR (status = 'pending' AND requester_id = ? AND addressee_id = ?)",
            me, otherId, otherId, me, me, otherId);
        if (n == 0) throw ApiException.notFound("Friend not found.");
    }

    boolean areFriends(UUID a, UUID b) {
        return count("SELECT count(*) FROM friendships WHERE status = 'accepted' AND LEAST(requester_id, addressee_id) = LEAST(?, ?) AND GREATEST(requester_id, addressee_id) = GREATEST(?, ?)", a, b, a, b) > 0;
    }
}
