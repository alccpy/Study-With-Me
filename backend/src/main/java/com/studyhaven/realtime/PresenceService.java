package com.studyhaven.realtime;

import com.studyhaven.character.AppearanceService;
import com.studyhaven.character.Look;
import com.studyhaven.social.PersonLookup;
import com.studyhaven.social.SocialDtos;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Service;

/**
 * Who is standing in which room right now, and where. Held in memory (one server instance), because it only matters while people are connected.
 * A user counts as present while at least one of their connections is subscribed to the room.
 */
@Service
public class PresenceService {
    public static final double MAX_X = 5.0, MAX_Z = 4.0;
    public static final Set<String> STATUSES = Set.of("idle", "focus", "break");

    public static final Set<String> CAT_STATES = Set.of("IDLE", "WALKING", "SITTING", "SLEEPING", "EATING", "DRINKING", "GROOMING", "STRETCHING", "SCRATCHING", "PLAYING", "SEEKING_ATTENTION", "BEING_PETTED");
    public static final int CAT_VARIANTS = 90, MAX_CAT_NAME = 40;
    /** What other people may see of a cat: how it looks, its name and where it is and what it is doing. Never its needs. */
    public record Cat(int variantId, String name, double x, double z, double heading, String state) {}
    public record Player(SocialDtos.Person person, double x, double z, double heading, boolean moving, String status, Cat cat, Look look) {}
    private static final class Entry { volatile Player player; final Set<String> subscriptions = ConcurrentHashMap.newKeySet(); Entry(Player p) { player = p; } }

    private final Map<UUID, Map<UUID, Entry>> rooms = new ConcurrentHashMap<>();
    private final PersonLookup people;
    private final AppearanceService appearance;
    public PresenceService(PersonLookup people, AppearanceService appearance) { this.people = people; this.appearance = appearance; }

    /** Returns true when this is the user's first connection in the room (so others should be told). */
    public boolean enter(UUID roomId, UUID userId, String subscriptionKey) {
        Map<UUID, Entry> room = rooms.computeIfAbsent(roomId, k -> new ConcurrentHashMap<>());
        boolean[] first = {false};
        room.compute(userId, (k, e) -> {
            if (e == null) { first[0] = true; e = new Entry(new Player(people.byId(userId), 0, 1.5, 0, false, "idle", null, appearance.get(userId))); }
            e.subscriptions.add(subscriptionKey);
            return e;
        });
        return first[0];
    }

    /** Returns true when that was the user's last connection in the room. */
    public boolean leave(UUID roomId, UUID userId, String subscriptionKey) {
        Map<UUID, Entry> room = rooms.get(roomId);
        if (room == null) return false;
        boolean[] gone = {false};
        room.computeIfPresent(userId, (k, e) -> { e.subscriptions.remove(subscriptionKey); if (e.subscriptions.isEmpty()) { gone[0] = true; return null; } return e; });
        if (room.isEmpty()) rooms.remove(roomId, room);
        return gone[0];
    }

    /** Removes the user from the room whatever their connections are (they left or were removed by the REST API). */
    public boolean evict(UUID roomId, UUID userId) {
        Map<UUID, Entry> room = rooms.get(roomId);
        boolean removed = room != null && room.remove(userId) != null;
        if (room != null && room.isEmpty()) rooms.remove(roomId, room);
        return removed;
    }

    public Set<UUID> presentUsers(UUID roomId) { Map<UUID, Entry> r = rooms.get(roomId); return r == null ? Set.of() : Set.copyOf(r.keySet()); }
    public boolean isPresent(UUID roomId, UUID userId) { Map<UUID, Entry> r = rooms.get(roomId); return r != null && r.containsKey(userId); }
    public Player get(UUID roomId, UUID userId) { Map<UUID, Entry> r = rooms.get(roomId); Entry e = r == null ? null : r.get(userId); return e == null ? null : e.player; }

    public boolean move(UUID roomId, UUID userId, double x, double z, double heading, boolean moving) {
        Player p = get(roomId, userId);
        if (p == null || !validPosition(x, z, heading)) return false;
        update(roomId, userId, new Player(p.person(), x, z, heading, moving, p.status(), p.cat(), p.look()));
        return true;
    }
    public boolean status(UUID roomId, UUID userId, String status) {
        Player p = get(roomId, userId);
        if (p == null || !STATUSES.contains(status)) return false;
        update(roomId, userId, new Player(p.person(), p.x(), p.z(), p.heading(), p.moving(), status, p.cat(), p.look()));
        return true;
    }
    /** Stores the owner's cat as shown to the room. Returns the cleaned cat, or null when it is invalid or the user is not present. */
    public Cat cat(UUID roomId, UUID userId, int variantId, String name, double x, double z, double heading, String state) {
        Player p = get(roomId, userId);
        String n = name == null ? "" : name.strip();
        if (p == null || variantId < 1 || variantId > CAT_VARIANTS || n.isEmpty() || n.length() > MAX_CAT_NAME || state == null || !CAT_STATES.contains(state) || !validPosition(x, z, heading)) return null;
        Cat c = new Cat(variantId, n, x, z, heading, state);
        update(roomId, userId, new Player(p.person(), p.x(), p.z(), p.heading(), p.moving(), p.status(), c, p.look()));
        return c;
    }
    /** Changes the look shown for this person in every room they are standing in. Returns those rooms. */
    public Set<UUID> setLook(UUID userId, Look look) {
        Set<UUID> changed = new HashSet<>();
        for (Map.Entry<UUID, Map<UUID, Entry>> r : rooms.entrySet()) {
            Entry e = r.getValue().get(userId);
            if (e == null) continue;
            Player p = e.player;
            e.player = new Player(p.person(), p.x(), p.z(), p.heading(), p.moving(), p.status(), p.cat(), look);
            changed.add(r.getKey());
        }
        return changed;
    }
    private void update(UUID roomId, UUID userId, Player np) { Map<UUID, Entry> r = rooms.get(roomId); Entry e = r == null ? null : r.get(userId); if (e != null) e.player = np; }

    static boolean validPosition(double x, double z, double heading) {
        return Double.isFinite(x) && Double.isFinite(z) && Double.isFinite(heading) && Math.abs(x) <= MAX_X && Math.abs(z) <= MAX_Z && Math.abs(heading) <= 10;
    }

    public List<Map<String, Object>> snapshot(UUID roomId) {
        List<Map<String, Object>> out = new ArrayList<>();
        Map<UUID, Entry> r = rooms.get(roomId);
        if (r != null) for (Entry e : r.values()) out.add(describe(e.player));
        return out;
    }
    public static Map<String, Object> describe(Player p) {
        Map<String, Object> m = new java.util.HashMap<>(Map.of("person", p.person(), "x", p.x(), "z", p.z(), "heading", p.heading(), "moving", p.moving(), "status", p.status()));
        if (p.cat() != null) m.put("cat", p.cat());
        if (p.look() != null) m.put("look", p.look());
        return m;
    }
    Set<UUID> rooms() { return new HashSet<>(rooms.keySet()); }
}
