package com.studyhaven.sound;

import com.studyhaven.web.ApiException;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SoundPresetService {
    public static final int MAX_PRESETS = 20, MAX_NAME = 40;
    /** Must match SOURCES in the frontend mixer and the CHECK on sound_preset_items. */
    static final Set<String> SOUND_TYPES = Set.of("rain", "snow", "wind", "thunderstorm", "purring", "boiling", "fireplace", "ocean");
    private final JdbcTemplate jdbc;

    public SoundPresetService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Transactional(readOnly = true)
    public List<SoundDtos.PresetView> list(UUID userId) {
        Map<UUID, SoundDtos.PresetView> out = new LinkedHashMap<>();
        Map<UUID, List<SoundDtos.Item>> items = new LinkedHashMap<>();
        jdbc.query("SELECT id, preset_name, created_at FROM sound_presets WHERE user_id = ? ORDER BY created_at, id", rs -> {
            UUID id = rs.getObject("id", UUID.class);
            List<SoundDtos.Item> l = new ArrayList<>();
            items.put(id, l);
            out.put(id, new SoundDtos.PresetView(id, rs.getString("preset_name"), l, rs.getTimestamp("created_at").toInstant()));
        }, userId);
        jdbc.query("SELECT i.preset_id, i.sound_type, i.volume, i.enabled, i.intensity FROM sound_preset_items i JOIN sound_presets p ON p.id = i.preset_id WHERE p.user_id = ? ORDER BY i.sound_type", rs -> {
            List<SoundDtos.Item> l = items.get(rs.getObject("preset_id", UUID.class));
            if (l != null) l.add(new SoundDtos.Item(rs.getString("sound_type"), Double.parseDouble(Float.toString(rs.getFloat("volume"))), rs.getBoolean("enabled"), rs.getInt("intensity")));
        }, userId);
        return new ArrayList<>(out.values());
    }

    private SoundDtos.PresetView one(UUID userId, UUID id) { return list(userId).stream().filter((p) -> p.id().equals(id)).findFirst().orElseThrow(); }

    /** Saves a preset. Repeating the same id for the same user returns the stored preset (200); a name already in use is 409 NAME_TAKEN. */
    @Transactional
    public SoundDtos.CreateResult create(UUID userId, SoundDtos.CreatePreset r) {
        String name = r.name().trim();
        if (name.isEmpty()) throw ApiException.badRequest("name", "Give the preset a name.");
        Set<String> seen = new HashSet<>();
        for (SoundDtos.Item it : r.items()) {
            if (!SOUND_TYPES.contains(it.soundType())) throw ApiException.badRequest("items", "Unknown sound: " + it.soundType() + ".");
            if (!seen.add(it.soundType())) throw ApiException.badRequest("items", "Each sound can appear once.");
        }
        UUID id = r.id() == null ? UUID.randomUUID() : r.id();
        if (r.id() != null) {
            Integer mine = jdbc.queryForObject("SELECT count(*) FROM sound_presets WHERE id = ? AND user_id = ?", Integer.class, id, userId);
            if (mine != null && mine > 0) return new SoundDtos.CreateResult(one(userId, id), false);
            Integer other = jdbc.queryForObject("SELECT count(*) FROM sound_presets WHERE id = ?", Integer.class, id);
            if (other != null && other > 0) throw ApiException.conflict("ID_TAKEN", "That id is already in use.");
        }
        Integer count = jdbc.queryForObject("SELECT count(*) FROM sound_presets WHERE user_id = ?", Integer.class, userId);
        if (count != null && count >= MAX_PRESETS) throw ApiException.conflict("LIMIT_REACHED", "You can save up to " + MAX_PRESETS + " presets.");
        try {
            jdbc.update("INSERT INTO sound_presets (id, user_id, preset_name, created_at) VALUES (?, ?, ?, ?)", id, userId, name, Timestamp.from(java.time.Instant.now()));
        } catch (DuplicateKeyException e) { throw ApiException.conflict("NAME_TAKEN", "You already have a preset with that name."); }
        for (SoundDtos.Item it : r.items()) {
            jdbc.update("INSERT INTO sound_preset_items (id, preset_id, sound_type, volume, enabled, intensity) VALUES (?, ?, ?, ?, ?, ?)",
                UUID.randomUUID(), id, it.soundType(), it.volume().floatValue(), it.enabled(), it.intensity());
        }
        return new SoundDtos.CreateResult(one(userId, id), true);
    }

    @Transactional
    public void delete(UUID userId, UUID id) {
        if (jdbc.update("DELETE FROM sound_presets WHERE id = ? AND user_id = ?", id, userId) == 0) throw ApiException.notFound("Preset not found.");
    }
}
