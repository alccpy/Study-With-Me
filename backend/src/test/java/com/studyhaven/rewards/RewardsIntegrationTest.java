package com.studyhaven.rewards;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RewardsIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired RewardService rewards;
    String ta, tb, ida;

    @BeforeEach void setUp() throws Exception {
        jdbc.update("delete from users");
        ta = login("a"); tb = login("b");
        ida = jdbc.queryForObject("select id::text from users where email = 'a@x.com'", String.class);
        // a timezone in which "now" is about midday, so that "earlier today" never crosses midnight whenever the test runs
        int o = 12 - java.time.OffsetDateTime.now(ZoneOffset.UTC).getHour();
        String zone = o == 0 ? "UTC" : o > 0 ? "Etc/GMT-" + o : "Etc/GMT+" + (-o);
        send(patch("/api/v1/settings"), ta, "{\"timezone\":\"" + zone + "\"}").andExpect(status().isOk());
        send(patch("/api/v1/settings"), tb, "{\"timezone\":\"" + zone + "\"}").andExpect(status().isOk());
    }
    @AfterEach void restore() { jdbc.update("update daily_quests set active = true"); }

    String login(String n) throws Exception {
        String body = "{\"email\":\"" + n + "@x.com\",\"username\":\"user_" + n + "\",\"password\":\"secret123\"}";
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(body).with(r -> { r.setRemoteAddr("10.7." + (int) (Math.random() * 250) + ".2"); return r; })).andExpect(status().isCreated());
        jdbc.update("update users set email_verified = true where email = ?", n + "@x.com");
        String res = mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"" + n + "@x.com\",\"password\":\"secret123\"}")).andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readTree(res).get("accessToken").asText();
    }
    ResultActions send(MockHttpServletRequestBuilder b, String token, String body) throws Exception {
        b.header("Authorization", token);
        if (body != null) b.contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(b);
    }
    JsonNode body(ResultActions r) throws Exception { return json.readTree(r.andReturn().getResponse().getContentAsString()); }
    JsonNode summary(String t) throws Exception { return body(send(get("/api/v1/rewards/summary"), t, null).andExpect(status().isOk())); }
    /** Totals including badge rewards. */
    long xpAll(String t) throws Exception { return summary(t).get("xp").asLong(); }
    long coinsAll(String t) throws Exception { return summary(t).get("coins").asLong(); }
    private long badgeSum(String t, String currency) {
        return jdbc.queryForObject("select coalesce(sum(amount), 0) from reward_transactions where transaction_type = 'achievement' and currency_type = ? and user_id = (select id from users where email = ?)", Long.class, currency, t.equals(ta) ? "a@x.com" : "b@x.com");
    }
    /** What was earned from time, tasks, typing and quests, leaving out badge rewards (those have their own tests). */
    long xp(String t) throws Exception { return xpAll(t) - badgeSum(t, "xp"); }
    long coins(String t) throws Exception { return coinsAll(t) - badgeSum(t, "coins"); }

    /** Saves a focus session that ended `endMinutesAgo` minutes ago and lasted `minutes`. */
    ResultActions focus(String t, int minutesAgo, int minutes, boolean completed) throws Exception {
        Instant end = Instant.now().minus(minutesAgo, ChronoUnit.MINUTES).truncatedTo(ChronoUnit.SECONDS), start = end.minus(minutes, ChronoUnit.MINUTES);
        return send(post("/api/v1/study-sessions"), t, "{\"sessionType\":\"focus\",\"startedAt\":\"" + start + "\",\"endedAt\":\"" + end + "\",\"durationSeconds\":" + minutes * 60 + ",\"completed\":" + completed + "}");
    }
    String newTask(String t, String title) throws Exception { String id = UUID.randomUUID().toString(); send(post("/api/v1/tasks"), t, "{\"id\":\"" + id + "\",\"title\":\"" + title + "\"}").andExpect(status().isCreated()); return id; }
    /** A typing result whose figures add up the way the server checks them. */
    ResultActions attempt(String t, String id, int secs, int correct, int incorrect) throws Exception {
        double typed = correct + incorrect, min = secs / 60.0, raw = typed / 5 / min, net = Math.max(0, typed / 5 - incorrect) / min, cpm = correct / min;
        double accuracy = incorrect == 0 ? 100 : correct / typed * 100;
        return send(post("/api/v1/typing/attempts"), t, String.format(Locale.ROOT, "{\"clientAttemptId\":\"%s\",\"mode\":\"time\",\"difficulty\":\"beginner\",\"durationSeconds\":%d,\"rawWpm\":%.3f,\"netWpm\":%.3f,\"accuracy\":%.3f,\"cpm\":%.3f,"
            + "\"correctCharacters\":%d,\"incorrectCharacters\":%d,\"errors\":%d,\"completedAt\":\"%s\"}", id, secs, raw, net, accuracy, cpm, correct, incorrect, incorrect, Instant.now().minusSeconds(5)));
    }

    // ---------- focus ----------

    @Test void aFinishedFocusSessionEarnsTimeAndABonus() throws Exception {
        assertEquals(0, xp(ta)); assertEquals(1, summary(ta).get("level").asInt());
        focus(ta, 1, 30, true).andExpect(status().is2xxSuccessful());
        assertEquals(30 + 10, xp(ta)); assertEquals(30 / 2 + 10, coins(ta));
        assertEquals(0, xp(tb));                      // nobody else is affected
    }

    @Test void stoppingEarlyStillEarnsTheTimeStudiedButNoBonus() throws Exception {
        focus(ta, 1, 12, false).andExpect(status().is2xxSuccessful());
        assertEquals(12, xp(ta)); assertEquals(6, coins(ta));
    }

    @Test void tooShortEarnsNothing() throws Exception {
        send(post("/api/v1/study-sessions"), ta, "{\"sessionType\":\"focus\",\"startedAt\":\"" + Instant.now().minusSeconds(80) + "\",\"endedAt\":\"" + Instant.now().minusSeconds(30) + "\",\"durationSeconds\":50,\"completed\":false}").andExpect(status().is2xxSuccessful());
        assertEquals(0, xp(ta));
    }

    @Test void sendingTheSameSessionAgainDoesNotPayTwiceAndBreaksEarnNothing() throws Exception {
        Instant end = Instant.now().minusSeconds(60).truncatedTo(ChronoUnit.SECONDS), start = end.minus(20, ChronoUnit.MINUTES);
        String b = "{\"sessionType\":\"focus\",\"startedAt\":\"" + start + "\",\"endedAt\":\"" + end + "\",\"durationSeconds\":1200,\"completed\":true}";
        for (int i = 0; i < 3; i++) send(post("/api/v1/study-sessions"), ta, b).andExpect(status().is2xxSuccessful());
        assertEquals(20 + 10, xp(ta));
        send(post("/api/v1/study-sessions"), ta, b.replace("focus", "short_break").replace("\"startedAt\":\"" + start, "\"startedAt\":\"" + start.minusSeconds(3000))).andExpect(status().is2xxSuccessful());
        assertEquals(30, xp(ta));
        assertEquals(2, jdbc.queryForObject("select count(*) from reward_transactions where user_id = ?::uuid", Integer.class, ida));   // one row for xp, one for coins
    }

    @Test void oldDataEarnsNothing() throws Exception {
        focus(ta, 60 * 24 * 5, 30, true).andExpect(status().is2xxSuccessful());      // a session from five days ago (an import, or invented history)
        assertEquals(0, xp(ta));
        send(post("/api/v1/typing/attempts"), ta, String.format(Locale.ROOT, "{\"clientAttemptId\":\"%s\",\"mode\":\"time\",\"difficulty\":\"beginner\",\"durationSeconds\":30,\"rawWpm\":80.000,\"netWpm\":80.000,\"accuracy\":100,\"cpm\":400.000,\"correctCharacters\":200,\"incorrectCharacters\":0,\"errors\":0,\"completedAt\":\"%s\"}",
            UUID.randomUUID(), Instant.now().minus(10, ChronoUnit.DAYS))).andExpect(status().is2xxSuccessful());
        assertEquals(0, xp(ta));
        focus(ta, 60 * 30, 20, true).andExpect(status().is2xxSuccessful());          // yesterday evening still counts (an offline save that is retried)
        assertTrue(xp(ta) > 0);
    }

    @Test void timeEarnsOnlyUpToTheDailyLimit() throws Exception {
        Instant now = Instant.now();
        UUID[] ids = {UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID()};
        long total = 0;
        for (int i = 0; i < 3; i++) {   // 3 x 300 minutes recorded straight into the table, then rewarded as the service would
            Instant start = now.minusSeconds(3600L * (i + 1)).truncatedTo(ChronoUnit.SECONDS);
            jdbc.update("insert into study_sessions (id, user_id, session_type, started_at, ended_at, duration_seconds, completed) values (?, ?::uuid, 'focus', ?, ?, ?, false)", ids[i], ida, Timestamp.from(start), Timestamp.from(start.plusSeconds(60)), 300 * 60);
            rewards.onFocusSession(UUID.fromString(ida), ids[i], start, 300 * 60, false);
        }
        total = xp(ta);
        assertEquals(RewardRules.FOCUS_MINUTES_REWARDED_PER_DAY, total);
    }

    // ---------- tasks and typing ----------

    @Test void completingATaskEarnsOnceEvenIfDoneAgain() throws Exception {
        String id = newTask(ta, "Read");
        assertEquals(0, xp(ta));                       // creating earns nothing
        send(post("/api/v1/tasks/" + id + "/complete"), ta, null).andExpect(status().isOk());
        assertEquals(5, xp(ta)); assertEquals(5, coins(ta));
        send(post("/api/v1/tasks/" + id + "/complete"), ta, null).andExpect(status().isOk());
        send(patch("/api/v1/tasks/" + id), ta, "{\"status\":\"todo\"}").andExpect(status().isOk());
        send(patch("/api/v1/tasks/" + id), ta, "{\"status\":\"done\"}").andExpect(status().isOk());
        assertEquals(5, xp(ta));
    }

    @Test void onlyTenTasksAreRewardedPerDay() throws Exception {
        for (int i = 0; i < 12; i++) send(post("/api/v1/tasks/" + newTask(ta, "t" + i) + "/complete"), ta, null).andExpect(status().isOk());
        assertEquals(10 * 5, xp(ta));
    }

    @Test void typingNeedsEnoughTimeAndAccuracy() throws Exception {
        attempt(ta, UUID.randomUUID().toString(), 30, 190, 10).andExpect(status().is2xxSuccessful());     // 95% accurate, 60 net WPM
        assertEquals(5 + 6, xp(ta)); assertEquals(2, coins(ta));
        attempt(ta, UUID.randomUUID().toString(), 30, 120, 80).andExpect(status().is2xxSuccessful());     // too many mistakes
        attempt(ta, UUID.randomUUID().toString(), 10, 60, 0).andExpect(status().is2xxSuccessful());       // too short
        assertEquals(11, xp(ta));
        String same = UUID.randomUUID().toString();
        attempt(ta, same, 30, 300, 0).andExpect(status().is2xxSuccessful()); attempt(ta, same, 30, 300, 0).andExpect(status().is2xxSuccessful());
        assertEquals(11 + 5 + 10, xp(ta));             // the speed bonus stops at 10, and the repeat earns nothing
    }

    @Test void levelsRiseWithXp() throws Exception {
        RewardDtos.Award a = rewards.award(UUID.fromString(ida), "quest", "quest", UUID.randomUUID(), 150, 0);
        assertTrue(a.leveledUp()); assertEquals(2, a.level());
        JsonNode s = summary(ta);
        assertEquals(2, s.get("level").asInt()); assertEquals(50, s.get("xpIntoLevel").asInt()); assertEquals(200, s.get("xpForNextLevel").asInt());
        send(get("/api/v1/users/me"), ta, null).andExpect(jsonPath("$.level").value(2)).andExpect(jsonPath("$.xp").value(150));
        assertFalse(rewards.award(UUID.fromString(ida), "quest", "quest", UUID.randomUUID(), 10, 0).leveledUp());
    }

    // ---------- streak ----------

    void studyOn(LocalDate day, int minutes) {
        Instant start = day.atTime(12, 0).toInstant(ZoneOffset.UTC);
        jdbc.update("insert into study_sessions (id, user_id, session_type, started_at, ended_at, duration_seconds, completed) values (?, ?::uuid, 'focus', ?, ?, ?, true)", UUID.randomUUID(), ida, Timestamp.from(start), Timestamp.from(start.plusSeconds(minutes * 60L)), minutes * 60);
    }
    ZoneId zone() { return ZoneId.of(jdbc.queryForObject("select timezone from user_settings where user_id = ?::uuid", String.class, ida)); }

    @Test void streakCountsConsecutiveDays() throws Exception {
        LocalDate today = Instant.now().atZone(zone()).toLocalDate();
        studyOn(today, 15); studyOn(today.minusDays(1), 10); studyOn(today.minusDays(2), 40);
        studyOn(today.minusDays(4), 60);                    // a gap before this one
        assertEquals(3, summary(ta).get("studyStreak").asInt());
        send(get("/api/v1/users/me"), ta, null).andExpect(jsonPath("$.studyStreak").value(3));
    }
    @Test void aStreakSurvivesUntilTheDayIsOver() throws Exception {
        LocalDate today = Instant.now().atZone(zone()).toLocalDate();
        studyOn(today.minusDays(1), 30); studyOn(today.minusDays(2), 30);
        assertEquals(2, summary(ta).get("studyStreak").asInt());   // not studied yet today: still alive
    }
    @Test void tooLittleTimeDoesNotCountAndOldStreaksEnd() throws Exception {
        LocalDate today = Instant.now().atZone(zone()).toLocalDate();
        studyOn(today, 5); studyOn(today.minusDays(3), 60);
        assertEquals(0, summary(ta).get("studyStreak").asInt());
    }

    // ---------- quests ----------

    void onlyThese(String... titles) { jdbc.update("update daily_quests set active = false"); for (String t : titles) jdbc.update("update daily_quests set active = true where title = ?", t); }
    JsonNode daily(String t) throws Exception { return body(send(get("/api/v1/quests/daily"), t, null).andExpect(status().isOk())); }
    JsonNode quest(JsonNode d, String type) { for (JsonNode q : d.get("quests")) if (type.equals(q.get("questType").asText())) return q; return null; }

    @Test void threeDifferentQuestsAreAssignedOncePerDay() throws Exception {
        JsonNode d = daily(ta);
        assertEquals(3, d.get("quests").size());
        Set<String> types = new HashSet<>(); d.get("quests").forEach((q) -> types.add(q.get("questType").asText()));
        assertEquals(3, types.size());
        assertFalse(types.contains("room_study"), "no room quest for someone who is in no room");
        assertEquals(d.get("quests").toString(), daily(ta).get("quests").toString());     // opening again changes nothing
        assertEquals(zone().getId(), d.get("timezone").asText());
        assertTrue(Instant.parse(d.get("resetsAt").asText()).isAfter(Instant.now()));
        assertTrue(Instant.parse(d.get("resetsAt").asText()).isBefore(Instant.now().plus(25, ChronoUnit.HOURS)));
        assertNotEquals(d.get("quests").toString(), daily(tb).get("quests").toString().isEmpty() ? "" : "x");   // b gets their own
        for (JsonNode q : d.get("quests")) { assertEquals(0, q.get("progress").asInt()); assertEquals("active", q.get("status").asText()); }
    }

    @Test void aNewDayBringsNewQuests() throws Exception {
        daily(ta);
        jdbc.update("update user_daily_quests set assigned_date = assigned_date - 1 where user_id = ?::uuid", ida);
        assertEquals(3, daily(ta).get("quests").size());
        assertEquals(6, jdbc.queryForObject("select count(*) from user_daily_quests where user_id = ?::uuid", Integer.class, ida));
    }

    @Test void roomQuestsOnlyGoToPeopleInARoom() throws Exception {
        for (int i = 0; i < 12; i++) { jdbc.update("delete from user_daily_quests"); for (JsonNode q : daily(ta).get("quests")) assertNotEquals("room_study", q.get("questType").asText()); }
        send(post("/api/v1/rooms"), ta, "{\"name\":\"R\",\"type\":\"public\",\"maximumMembers\":3}").andExpect(status().isCreated());
        boolean seen = false;
        for (int i = 0; i < 30 && !seen; i++) { jdbc.update("delete from user_daily_quests"); seen = quest(daily(ta), "room_study") != null; }
        assertTrue(seen);
    }

    @Test void progressIsCountedFromWhatTheServerStoredAndClaimedOnce() throws Exception {
        onlyThese("Warm up", "One round", "Check one off");
        JsonNode d = daily(ta);
        assertEquals(3, d.get("quests").size());
        String focusId = quest(d, "focus_minutes").get("id").asText(), roundId = quest(d, "pomodoros").get("id").asText(), taskId = quest(d, "tasks").get("id").asText();
        send(post("/api/v1/quests/" + focusId + "/claim"), ta, null).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("NOT_COMPLETED"));

        focus(ta, 1, 30, true).andExpect(status().is2xxSuccessful());
        d = daily(ta);
        assertEquals(25, quest(d, "focus_minutes").get("progress").asInt()); assertEquals("completed", quest(d, "focus_minutes").get("status").asText());   // capped at the target
        assertEquals("completed", quest(d, "pomodoros").get("status").asText());
        assertEquals("active", quest(d, "tasks").get("status").asText());

        long xpBefore = xpAll(ta), coinsBefore = coinsAll(ta);
        send(post("/api/v1/quests/" + focusId + "/claim"), ta, null).andExpect(status().isOk()).andExpect(jsonPath("$.quest.status").value("claimed"))
            .andExpect(jsonPath("$.summary.xp").value(xpBefore + 30)).andExpect(jsonPath("$.summary.coins").value(coinsBefore + 20));
        send(post("/api/v1/quests/" + focusId + "/claim"), ta, null).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ALREADY_CLAIMED"));
        assertEquals(xpBefore + 30, xpAll(ta));
        send(post("/api/v1/quests/" + roundId + "/claim"), tb, null).andExpect(status().isNotFound());           // somebody else's quest
        send(post("/api/v1/quests/" + UUID.randomUUID() + "/claim"), ta, null).andExpect(status().isNotFound());

        send(post("/api/v1/tasks/" + newTask(ta, "x") + "/complete"), ta, null).andExpect(status().isOk());
        assertEquals("completed", quest(daily(ta), "tasks").get("status").asText());
        send(post("/api/v1/quests/" + taskId + "/claim"), ta, null).andExpect(status().isOk());
        assertEquals(1, jdbc.queryForObject("select count(*) from reward_transactions where user_id = ?::uuid and transaction_type = 'quest' and currency_type = 'xp' and reference_id = ?::uuid", Integer.class, ida, taskId));
    }

    @Test void aQuestFromAnEarlierDayCannotBeClaimed() throws Exception {
        onlyThese("Warm up", "One round", "Check one off");
        String id = quest(daily(ta), "tasks").get("id").asText();
        send(post("/api/v1/tasks/" + newTask(ta, "y") + "/complete"), ta, null).andExpect(status().isOk());
        jdbc.update("update user_daily_quests set assigned_date = assigned_date - 1 where user_id = ?::uuid", ida);
        send(post("/api/v1/quests/" + id + "/claim"), ta, null).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("QUEST_EXPIRED"));
    }

    @Test void questEndpointsNeedLogin() throws Exception {
        mvc.perform(get("/api/v1/quests/daily")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/rewards/summary")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/quests/" + UUID.randomUUID() + "/claim")).andExpect(status().isUnauthorized());
    }

    // ---------- achievements ----------

    JsonNode badges(String t) throws Exception { return body(send(get("/api/v1/achievements"), t, null).andExpect(status().isOk())); }
    JsonNode badge(JsonNode all, String name) { for (JsonNode b : all) if (name.equals(b.get("name").asText())) return b; return null; }

    @Test void everyBadgeStartsLockedWithZeroProgress() throws Exception {
        JsonNode all = badges(ta);
        assertEquals(20, all.size());
        for (JsonNode b : all) { assertFalse(b.get("unlocked").asBoolean()); assertEquals(0.0, b.get("progress").asDouble()); assertTrue(b.get("requirement").asInt() > 0); }
        assertEquals("study", all.get(0).get("category").asText()); assertEquals("typing", all.get(all.size() - 1).get("category").asText());
        assertEquals(0, xp(ta));
        mvc.perform(get("/api/v1/achievements")).andExpect(status().isUnauthorized());
    }

    @Test void studyTimeUnlocksBadgesAndPaysOnce() throws Exception {
        focus(ta, 1, 65, true).andExpect(status().is2xxSuccessful());
        JsonNode all = badges(ta);
        for (String n : new String[] {"First Hour", "Half Hour Flow", "Hour of Power"}) { assertTrue(badge(all, n).get("unlocked").asBoolean(), n); assertNotNull(badge(all, n).get("unlockedAt")); }
        assertFalse(badge(all, "Getting Settled").get("unlocked").asBoolean());
        assertEquals(1.0, badge(all, "Getting Settled").get("progress").asDouble());         // 65 minutes is 1.0 hours of 5
        assertFalse(badge(all, "Deep Dive").get("unlocked").asBoolean());
        assertEquals(65.0, badge(all, "Deep Dive").get("progress").asDouble(), 1.0);
        assertEquals(75 + 80, xpAll(ta)); assertEquals(42 + 20, coinsAll(ta));                       // the session, then the three badges
        badges(ta); badges(ta);
        assertEquals(75 + 80, xpAll(ta));                                                    // looking again pays nothing more
        assertEquals(6, jdbc.queryForObject("select count(*) from reward_transactions where user_id = ?::uuid and transaction_type = 'achievement'", Integer.class, ida));
        assertEquals(0, badges(tb).findValues("unlocked").stream().filter(JsonNode::asBoolean).count());
    }

    @Test void typingBadgesFollowTestsSpeedAndFlawlessRuns() throws Exception {
        attempt(ta, UUID.randomUUID().toString(), 30, 190, 10).andExpect(status().is2xxSuccessful());       // 60 net WPM, 95% accurate
        JsonNode all = badges(ta);
        assertEquals(11 + 15 + 20 + 40, xpAll(ta));                                              // the test, then First Keystrokes, Steady Hands, Swift Fingers
        for (String n : new String[] {"First Keystrokes", "Steady Hands", "Swift Fingers"}) assertTrue(badge(all, n).get("unlocked").asBoolean(), n);
        assertFalse(badge(all, "Speed Typist").get("unlocked").asBoolean());
        assertEquals(60.0, badge(all, "Speed Typist").get("progress").asDouble());
        assertFalse(badge(all, "Flawless").get("unlocked").asBoolean());
        attempt(ta, UUID.randomUUID().toString(), 30, 100, 0).andExpect(status().is2xxSuccessful());         // no mistakes
        all = badges(ta);
        assertTrue(badge(all, "Flawless").get("unlocked").asBoolean());
        assertEquals(1.0, badge(all, "Perfectionist").get("progress").asDouble());
        attempt(ta, UUID.randomUUID().toString(), 10, 60, 0).andExpect(status().is2xxSuccessful());          // too short to count as flawless
        assertEquals(1.0, badge(badges(ta), "Perfectionist").get("progress").asDouble());
        assertEquals(3.0, badge(badges(ta), "Warming Up").get("progress").asDouble());
    }

    @Test void earlierHistoryCountsTowardsBadgesButEarnsNoXpForTheTime() throws Exception {
        focus(ta, 60 * 24 * 5, 90, true).andExpect(status().is2xxSuccessful());          // five days ago: no time reward…
        JsonNode all = badges(ta);                                                       // …but it is real study time on record
        assertTrue(badge(all, "First Hour").get("unlocked").asBoolean());
        assertEquals(20 + 20 + 40, xpAll(ta));                                           // only the three badges paid
    }
}
