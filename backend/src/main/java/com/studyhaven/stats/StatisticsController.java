package com.studyhaven.stats;

import static com.studyhaven.user.UserController.id;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/users/me")
public class StatisticsController {
    public record Statistics(long totalStudySeconds, long completedFocusSessions, long tasksOpen, long tasksDone, long typingAttempts, java.math.BigDecimal bestNetWpm) {}

    private final JdbcTemplate jdbc;
    public StatisticsController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @GetMapping("/statistics")
    @Transactional(readOnly = true)
    public Statistics statistics(@AuthenticationPrincipal Jwt jwt) {
        UUID u = id(jwt);
        return jdbc.queryForObject("""
            select coalesce((select total_study_seconds from user_profiles where user_id = ?), 0),
                   (select count(*) from study_sessions where user_id = ? and session_type = 'focus' and completed),
                   (select count(*) from tasks where user_id = ? and status <> 'done'),
                   (select count(*) from tasks where user_id = ? and status = 'done'),
                   (select count(*) from typing_attempts where user_id = ?),
                   (select max(net_wpm) from typing_attempts where user_id = ?)""",
            (rs, i) -> new Statistics(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getLong(4), rs.getLong(5), rs.getBigDecimal(6)), u, u, u, u, u, u);
    }
}
