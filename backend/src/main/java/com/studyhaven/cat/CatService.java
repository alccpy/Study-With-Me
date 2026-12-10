package com.studyhaven.cat;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.studyhaven.web.ApiException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** One cat per user, owned by the user. Every query is scoped by owner_id, so another user's cat is simply "not found". */
@Service
public class CatService {
    public static final String DEFAULT_NAME = "My cat";
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final Clock clock;

    public CatService(JdbcTemplate jdbc, ObjectMapper json, Clock clock) { this.jdbc = jdbc; this.json = json; this.clock = clock; }

    private static final String COLS = "id, variant_id, cat_name, hunger, thirst, energy, happiness, playfulness, current_state, position_data::text AS position_data, last_simulated_at, updated_at";

    private RowMapper<CatDtos.CatView> mapper() {
        return (rs, i) -> {
            CatDtos.Position pos = null;
            String pd = rs.getString("position_data");
            if (pd != null) { try { pos = json.readValue(pd, CatDtos.Position.class); } catch (JsonProcessingException e) { pos = null; } }
            Timestamp sim = rs.getTimestamp("last_simulated_at");
            return new CatDtos.CatView(rs.getObject("id", UUID.class), rs.getInt("variant_id"), rs.getString("cat_name"),
                new CatDtos.Needs((double) rs.getInt("hunger"), (double) rs.getInt("thirst"), (double) rs.getInt("energy"), (double) rs.getInt("happiness"), (double) rs.getInt("playfulness")),
                pos, rs.getString("current_state"), sim == null ? null : sim.toInstant(), rs.getTimestamp("updated_at").toInstant());
        };
    }

    @Transactional(readOnly = true)
    public CatDtos.CatView mine(UUID userId) {
        return find("owner_id = ?", userId).orElseThrow(() -> ApiException.notFound("You have no cat yet."));
    }
    @Transactional(readOnly = true)
    public CatDtos.CatView byId(UUID userId, UUID catId) {
        return find("id = ? AND owner_id = ?", catId, userId).orElseThrow(() -> ApiException.notFound("Cat not found."));
    }
    @Transactional(readOnly = true)
    public CatDtos.CatStatus status(UUID userId, UUID catId) {
        CatDtos.CatView c = byId(userId, catId);
        return new CatDtos.CatStatus(c.id(), c.needs(), c.currentState(), c.lastSimulatedAt());
    }

    private Optional<CatDtos.CatView> find(String where, Object... args) {
        return jdbc.query("SELECT " + COLS + " FROM cats WHERE " + where, mapper(), args).stream().findFirst();
    }

    /** Creates the user's cat on the first call and updates it afterwards (the user is choosing a variant, not adopting). */
    @Transactional
    public CatDtos.CatView save(UUID userId, CatDtos.SaveCat r) {
        Integer exists = jdbc.queryForObject("SELECT count(*) FROM cat_variants WHERE id = ? AND available", Integer.class, r.variantId());
        if (exists == null || exists == 0) throw ApiException.badRequest("variantId", "Choose one of the available cat variants.");
        String name = r.name() == null ? null : r.name().trim();
        if (name != null && name.isEmpty()) throw ApiException.badRequest("name", "Give your cat a name.");

        // Insert first and rely on the UNIQUE (owner_id) constraint, so two simultaneous first saves cannot create two cats.
        jdbc.update("INSERT INTO cats (id, owner_id, variant_id, cat_name) VALUES (?, ?, ?, ?) ON CONFLICT (owner_id) DO NOTHING",
            UUID.randomUUID(), userId, r.variantId(), name == null ? DEFAULT_NAME : name);
        jdbc.update("UPDATE cats SET variant_id = ?, cat_name = COALESCE(?, cat_name), updated_at = now() WHERE owner_id = ?", r.variantId(), name, userId);

        CatDtos.State s = r.state();
        if (s != null) {
            Instant now = clock.instant();
            Instant saved = Instant.ofEpochMilli(s.savedAt());
            if (saved.isAfter(now.plus(Duration.ofMinutes(5))) || saved.isBefore(Instant.parse("2020-01-01T00:00:00Z"))) throw ApiException.badRequest("state.savedAt", "That time is not valid.");
            if (saved.isAfter(now)) saved = now;
            String position;
            try { position = json.writeValueAsString(s.position()); } catch (JsonProcessingException e) { throw ApiException.badRequest("state.position", "That position is not valid."); }
            CatDtos.Needs n = s.needs();
            jdbc.update("UPDATE cats SET hunger = ?, thirst = ?, energy = ?, happiness = ?, playfulness = ?, current_state = ?, position_data = ?::jsonb, last_simulated_at = ?, updated_at = now() WHERE owner_id = ?",
                Math.round(n.hunger()), Math.round(n.thirst()), Math.round(n.energy()), Math.round(n.happiness()), Math.round(n.playfulness()),
                s.currentState(), position, Timestamp.from(saved), userId);
        }
        return mine(userId);
    }
}
