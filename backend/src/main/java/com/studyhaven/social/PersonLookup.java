package com.studyhaven.social;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Component;

/** The few profile fields any signed-in user may see about someone else. */
@Component
public class PersonLookup {
    private static final String SQL = "SELECT user_id, username, display_name, avatar_id, level, study_streak FROM user_profiles WHERE ";
    private static final RowMapper<SocialDtos.Person> MAP = (rs, i) -> new SocialDtos.Person(rs.getObject("user_id", UUID.class), rs.getString("username"), rs.getString("display_name"), rs.getString("avatar_id"), rs.getInt("level"), rs.getInt("study_streak"));
    private final JdbcTemplate jdbc;
    public PersonLookup(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public SocialDtos.Person byId(UUID id) { return jdbc.query(SQL + "user_id = ?", MAP, id).stream().findFirst().orElse(null); }
    public SocialDtos.Person byUsername(String username) { return jdbc.query(SQL + "lower(username) = lower(?)", MAP, username).stream().findFirst().orElse(null); }
}
