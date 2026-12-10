package com.studyhaven.cat;

import com.fasterxml.jackson.databind.JsonNode;
import com.studyhaven.web.ApiException;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What is equipped on a cat (Phase 10d): one food, one water and one toy, chosen from items the owner has bought.
 * Items are never used up. With nothing equipped the cat has plain kibble and tap water and no toy.
 */
@Service
public class CatItemService {
    private static final List<String> SLOTS = List.of("food", "water", "toy");
    public record Equipped(UUID furnitureId, String name, String assetPath, int effect) {}
    public record Items(Equipped food, Equipped water, Equipped toy) {}

    private final JdbcTemplate jdbc;
    public CatItemService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Transactional(readOnly = true)
    public Items mine(UUID userId) {
        UUID cat = catOf(userId);
        if (cat == null) throw ApiException.notFound("You have no cat yet.");
        return items(cat);
    }

    @Transactional
    public Items update(UUID userId, UUID catId, JsonNode body) {
        UUID cat = jdbc.queryForList("select id from cats where id = ? and owner_id = ?", UUID.class, catId, userId).stream().findFirst().orElseThrow(() -> ApiException.notFound("Cat not found."));
        if (body == null || !body.isObject()) throw ApiException.badRequest("food", "Choose food, water or a toy.");
        for (String slot : SLOTS) {
            if (!body.has(slot)) continue;
            JsonNode v = body.get(slot);
            if (v.isNull()) { jdbc.update("delete from cat_items where cat_id = ? and item_type = ?", cat, slot); continue; }
            UUID furniture;
            try { furniture = UUID.fromString(v.asText()); } catch (IllegalArgumentException e) { throw ApiException.badRequest(slot, "That is not a valid item."); }
            List<String> kind = jdbc.queryForList("select f.kind from furniture_items f join user_inventory i on i.furniture_id = f.id where f.id = ? and i.user_id = ?", String.class, furniture, userId);
            if (kind.isEmpty()) throw ApiException.notFound("You don't own that item.");
            if (!kind.get(0).equals(slot)) throw ApiException.badRequest(slot, "That item is not " + (slot.equals("toy") ? "a toy." : slot + "."));
            jdbc.update("insert into cat_items (id, cat_id, item_type, furniture_id) values (?, ?, ?, ?) on conflict (cat_id, item_type) do update set furniture_id = excluded.furniture_id, updated_at = now()", UUID.randomUUID(), cat, slot, furniture);
        }
        return items(cat);
    }

    private UUID catOf(UUID userId) { return jdbc.queryForList("select id from cats where owner_id = ?", UUID.class, userId).stream().findFirst().orElse(null); }

    private Items items(UUID cat) {
        Equipped[] r = new Equipped[3];
        jdbc.query("select ci.item_type, f.id, f.name, f.asset_path, f.effect from cat_items ci join furniture_items f on f.id = ci.furniture_id where ci.cat_id = ?", rs -> {
            r[SLOTS.indexOf(rs.getString("item_type"))] = new Equipped(rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("asset_path"), rs.getInt("effect"));
        }, cat);
        return new Items(r[0], r[1], r[2]);
    }
}
