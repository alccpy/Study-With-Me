package com.studyhaven.character;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Stores each person's character look as JSON on their profile. No look yet (null) means the person still has to set up their character. */
@Service
public class AppearanceService {
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    public AppearanceService(JdbcTemplate jdbc, ObjectMapper json) { this.jdbc = jdbc; this.json = json; }

    public Look get(UUID userId) {
        List<String> rows = jdbc.query("SELECT look::text FROM user_profiles WHERE user_id = ?", (rs, i) -> rs.getString(1), userId);
        String raw = rows.isEmpty() ? null : rows.get(0);
        if (raw == null) return null;
        try { return json.readValue(raw, Look.class); } catch (JsonProcessingException e) { return null; }
    }

    public Look save(UUID userId, Look look) {
        try { jdbc.update("UPDATE user_profiles SET look = ?::jsonb WHERE user_id = ?", json.writeValueAsString(look), userId); }
        catch (JsonProcessingException e) { throw new IllegalStateException(e); }
        return look;
    }
}
