package com.studyhaven.furniture;

import com.studyhaven.realtime.RoomBroadcaster;
import com.studyhaven.realtime.RoomEvent;
import com.studyhaven.social.RoomAccess;
import com.studyhaven.web.ApiException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Furniture shop, inventory and room layouts (Phase 10c).
 * Purchases are final (own one of each, no selling). A layout is either a user's personal room or a shared room
 * the user hosts; only the host edits a shared room and everyone in it sees the host's furniture.
 * The server checks bounds and solid-on-solid overlap. It does not know the room's fixed colliders (desk, shelves...);
 * the client editor keeps items off those.
 */
@Service
public class FurnitureService {
    public static final double HALF_W = 5.0, HALF_D = 4.0;          // the room is 10 x 8, centred on the origin
    private static final double EPS = 1e-6;

    public record Item(UUID id, String name, String category, String description, long price, String assetPath, double width, double depth, boolean walkable, String kind, int effect, boolean owned) {}
    public record Placed(UUID inventoryId, UUID furnitureId, String name, String assetPath, double width, double depth, boolean walkable, double x, double z, double rotationY) {}
    public record OwnedItem(UUID inventoryId, UUID furnitureId, String name, String category, String assetPath, double width, double depth, boolean walkable, String kind, int effect, boolean placed, UUID placedInRoom, boolean equipped) {}
    public record Purchase(UUID inventoryId, UUID furnitureId, long coinsLeft) {}
    public record Place(Double x, Double z, Double rotationY) {}

    private final JdbcTemplate jdbc;
    private final RoomAccess access;
    private final RoomBroadcaster out;
    public FurnitureService(JdbcTemplate jdbc, RoomAccess access, RoomBroadcaster out) { this.jdbc = jdbc; this.access = access; this.out = out; }

    // ---------- shop and inventory ----------

    public List<Item> catalogue(UUID me) {
        return jdbc.query("select f.*, exists(select 1 from user_inventory i where i.user_id = ? and i.furniture_id = f.id) as owned from furniture_items f where f.available order by f.price, f.name",
            (rs, n) -> new Item(rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("category"), rs.getString("description"), rs.getLong("price"), rs.getString("asset_path"),
                rs.getDouble("width"), rs.getDouble("depth"), rs.getBoolean("walkable"), rs.getString("kind"), rs.getInt("effect"), rs.getBoolean("owned")), me);
    }

    public List<OwnedItem> inventory(UUID me) {
        return jdbc.query("""
            select i.id as inv, f.id as fid, f.name, f.category, f.asset_path, f.width, f.depth, f.walkable, f.kind, f.effect, rf.id as placed_id, rf.room_id,
                   exists(select 1 from cat_items ci join cats c on c.id = ci.cat_id where c.owner_id = i.user_id and ci.furniture_id = f.id) as equipped
            from user_inventory i join furniture_items f on f.id = i.furniture_id left join room_furniture rf on rf.inventory_id = i.id
            where i.user_id = ? order by i.purchased_at, f.name""",
            (rs, n) -> new OwnedItem(rs.getObject("inv", UUID.class), rs.getObject("fid", UUID.class), rs.getString("name"), rs.getString("category"), rs.getString("asset_path"),
                rs.getDouble("width"), rs.getDouble("depth"), rs.getBoolean("walkable"), rs.getString("kind"), rs.getInt("effect"), rs.getObject("placed_id") != null, rs.getObject("room_id", UUID.class), rs.getBoolean("equipped")), me);
    }

    @Transactional
    public Purchase purchase(UUID me, UUID furnitureId) {
        if (furnitureId == null) throw ApiException.badRequest("furnitureId", "Choose an item.");
        // the profile row lock serialises two purchases by the same person, so coins can never be spent twice
        Long coins = single("select coins from user_profiles where user_id = ? for update", Long.class, me);
        if (coins == null) throw ApiException.notFound("Profile not found.");
        List<Long> price = jdbc.queryForList("select price from furniture_items where id = ? and available", Long.class, furnitureId);
        if (price.isEmpty()) throw ApiException.notFound("That item is not in the shop.");
        if (count("select count(*) from user_inventory where user_id = ? and furniture_id = ?", me, furnitureId) > 0) throw ApiException.conflict("ALREADY_OWNED", "You already own this item.");
        if (coins < price.get(0)) throw ApiException.conflict("NOT_ENOUGH_COINS", "You need " + (price.get(0) - coins) + " more coins.");
        UUID inv = UUID.randomUUID();
        jdbc.update("insert into user_inventory (id, user_id, furniture_id) values (?, ?, ?)", inv, me, furnitureId);
        jdbc.update("update user_profiles set coins = coins - ?, updated_at = now() where user_id = ?", price.get(0), me);
        jdbc.update("insert into reward_transactions (id, user_id, transaction_type, currency_type, amount, reference_type, reference_id) values (?, ?, 'purchase', 'coins', ?, 'furniture', ?)", UUID.randomUUID(), me, price.get(0), furnitureId);
        return new Purchase(inv, furnitureId, coins - price.get(0));
    }

    // ---------- layouts ----------

    public static final java.util.Set<String> THEMES = java.util.Set.of("study", "library", "cafe", "rooftop");

    /** The look of your personal room. Each look has its own furniture layout. */
    public String theme(UUID me) {
        List<String> t = jdbc.queryForList("select room_theme from user_profiles where user_id = ?", String.class, me);
        return t.isEmpty() ? "study" : t.get(0);
    }

    @Transactional
    public String setTheme(UUID me, String theme) {
        if (theme == null || !THEMES.contains(theme)) throw ApiException.badRequest("theme", "Choose one of: study, library, cafe, rooftop.");
        if (jdbc.update("update user_profiles set room_theme = ?, updated_at = now() where user_id = ?", theme, me) == 0) throw ApiException.notFound("Profile not found.");
        return theme;
    }

    public List<Placed> personal(UUID me) { return layout(null, me, theme(me)); }

    public List<Placed> shared(UUID me, UUID roomId) { access.requireMember(roomId, me); return layout(roomId, null, null); }

    @Transactional
    public Placed place(UUID me, UUID roomId, UUID inventoryId, Place p) {
        if (roomId != null) requireHost(me, roomId);
        Map<String, Object> item = ownedItem(me, inventoryId);
        requireFurniture(item);
        if (p == null || p.x() == null || p.z() == null) throw ApiException.badRequest("x", "Give a position.");
        double rot = quarterTurns(p.rotationY());
        double w = ((Number) item.get("width")).doubleValue(), d = ((Number) item.get("depth")).doubleValue();
        boolean walkable = (Boolean) item.get("walkable");
        boolean swap = Math.round(rot / (Math.PI / 2)) % 2 != 0;
        double fw = swap ? d : w, fd = swap ? w : d;
        double x = p.x(), z = p.z();
        if (!Double.isFinite(x) || !Double.isFinite(z)) throw ApiException.badRequest("x", "Give a position.");
        if (Math.abs(x) > HALF_W - fw / 2 + EPS || Math.abs(z) > HALF_D - fd / 2 + EPS) throw ApiException.badRequest("x", "That item does not fit there; keep it inside the room.");
        if (!walkable) {
            List<Map<String, Object>> others = jdbc.queryForList("""
                select rf.position_x as x, rf.position_z as z, rf.rotation_y as rot, f.width, f.depth from room_furniture rf
                join user_inventory i on i.id = rf.inventory_id join furniture_items f on f.id = i.furniture_id
                where rf.inventory_id <> ? and not f.walkable and (rf.room_id is not distinct from ?::uuid) and (?::uuid is not null or (rf.owner_id = ? and rf.theme = ?))""", inventoryId, roomId, roomId, me, theme(me));
            for (Map<String, Object> o : others) {
                boolean s = Math.round(((Number) o.get("rot")).doubleValue() / (Math.PI / 2)) % 2 != 0;
                double ow = ((Number) o.get(s ? "depth" : "width")).doubleValue(), od = ((Number) o.get(s ? "width" : "depth")).doubleValue();
                if (Math.abs(x - ((Number) o.get("x")).doubleValue()) < (fw + ow) / 2 - EPS && Math.abs(z - ((Number) o.get("z")).doubleValue()) < (fd + od) / 2 - EPS)
                    throw ApiException.conflict("OVERLAP", "Another item is in the way.");
            }
        }
        // moving it replaces any earlier spot, in any room
        jdbc.update("delete from room_furniture where inventory_id = ?", inventoryId);
        jdbc.update("insert into room_furniture (id, room_id, owner_id, inventory_id, position_x, position_z, rotation_y, theme) values (?, ?, ?, ?, ?, ?, ?, ?)", UUID.randomUUID(), roomId, me, inventoryId, x, z, rot, roomId == null ? theme(me) : "study");
        Placed placed = new Placed(inventoryId, (UUID) item.get("furniture_id"), (String) item.get("name"), (String) item.get("asset_path"), w, d, walkable, x, z, rot);
        announce(roomId, me, "placed", placed);
        return placed;
    }

    @Transactional
    public void remove(UUID me, UUID roomId, UUID inventoryId) {
        if (roomId != null) requireHost(me, roomId);
        ownedItem(me, inventoryId);
        int n = jdbc.update("delete from room_furniture where inventory_id = ? and (room_id is not distinct from ?::uuid)", inventoryId, roomId);
        if (n > 0) announce(roomId, me, "removed", Map.of("inventoryId", inventoryId));
    }

    /** Called when a member leaves a room: their furniture goes back to their inventory. Clients refetch on "reset". */
    public void clearHostFurniture(UUID roomId, UUID userId) {
        if (jdbc.update("delete from room_furniture where room_id = ? and owner_id = ?", roomId, userId) > 0) announce(roomId, userId, "reset", Map.of());
    }

    // ---------- helpers ----------

    private List<Placed> layout(UUID roomId, UUID owner, String theme) {
        return jdbc.query("""
            select rf.inventory_id, f.id as fid, f.name, f.asset_path, f.width, f.depth, f.walkable, rf.position_x, rf.position_z, rf.rotation_y
            from room_furniture rf join user_inventory i on i.id = rf.inventory_id join furniture_items f on f.id = i.furniture_id
            where (rf.room_id is not distinct from ?::uuid) and (?::uuid is not null or (rf.owner_id = ? and rf.theme = ?)) order by rf.placed_at, rf.id""",
            (rs, n) -> new Placed(rs.getObject("inventory_id", UUID.class), rs.getObject("fid", UUID.class), rs.getString("name"), rs.getString("asset_path"), rs.getDouble("width"), rs.getDouble("depth"),
                rs.getBoolean("walkable"), rs.getDouble("position_x"), rs.getDouble("position_z"), rs.getDouble("rotation_y")), roomId, roomId, owner, theme);
    }

    private void requireHost(UUID me, UUID roomId) {
        access.requireMember(roomId, me);
        if (!access.isHost(roomId, me)) throw ApiException.forbidden("Only the host can change this room's furniture.");
    }

    private Map<String, Object> ownedItem(UUID me, UUID inventoryId) {
        List<Map<String, Object>> r = jdbc.queryForList("select i.furniture_id, f.name, f.asset_path, f.width, f.depth, f.walkable, f.kind from user_inventory i join furniture_items f on f.id = i.furniture_id where i.id = ? and i.user_id = ?", inventoryId, me);
        if (r.isEmpty()) throw ApiException.notFound("You don't own that item.");
        return r.get(0);
    }
    /** Cat items go on the cat, not in a room. */
    private static void requireFurniture(Map<String, Object> item) {
        if (!"furniture".equals(item.get("kind"))) throw ApiException.badRequest("inventoryId", "That item goes on your cat, not in a room.");
    }

    /** Only quarter turns are allowed, so footprints stay axis-aligned. */
    private static double quarterTurns(Double rot) {
        double r = rot == null ? 0 : rot;
        double q = r / (Math.PI / 2);
        if (!Double.isFinite(r) || Math.abs(q - Math.rint(q)) > 1e-3) throw ApiException.badRequest("rotationY", "Rotate in quarter turns.");
        long k = ((Math.round(q) % 4) + 4) % 4;
        return k * Math.PI / 2;
    }

    private void announce(UUID roomId, UUID sender, String action, Object item) {
        if (roomId != null) out.publish(RoomEvent.of("furniture.updated", roomId, sender, Map.of("action", action, "item", item)));
    }

    private <T> T single(String sql, Class<T> type, Object... args) { List<T> l = jdbc.queryForList(sql, type, args); return l.isEmpty() ? null : l.get(0); }
    private long count(String sql, Object... args) { Long n = jdbc.queryForObject(sql, Long.class, args); return n == null ? 0 : n; }
}
