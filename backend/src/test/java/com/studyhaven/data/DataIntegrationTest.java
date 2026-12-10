package com.studyhaven.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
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
class DataIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    String ta, tb, idA, idB;

    @BeforeEach void setUp() throws Exception {
        jdbc.update("delete from users");
        JsonNode a = register("a"), b = register("b");
        ta = "Bearer " + a.get("accessToken").asText(); idA = a.at("/user/id").asText();
        tb = "Bearer " + b.get("accessToken").asText(); idB = b.at("/user/id").asText();
    }

    JsonNode register(String n) throws Exception {
        String body = "{\"email\":\"" + n + "@x.com\",\"username\":\"user_" + n + "\",\"password\":\"secret123\"}";
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(body).with(r -> { r.setRemoteAddr("10.0." + (int) (Math.random() * 250) + ".2"); return r; }))
            .andExpect(status().isCreated());
        jdbc.update("update users set email_verified = true where email = ?", n + "@x.com");   // verification itself is covered in AuthIntegrationTest
        String res = mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"" + n + "@x.com\",\"password\":\"secret123\"}"))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(res);
    }

    ResultActions send(MockHttpServletRequestBuilder b, String token, String body) throws Exception {
        b.header("Authorization", token);
        if (body != null) b.contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(b);
    }

    String createTask(String token, String body) throws Exception {
        String res = send(post("/api/v1/tasks"), token, body).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return json.readTree(res).get("id").asText();
    }

    // ---- tasks ----

    @Test void taskLifecycle() throws Exception {
        String id = createTask(ta, "{\"title\":\"  Read chapter 3 \",\"description\":\"pp. 40-60\",\"priority\":\"high\",\"dueDate\":\"2026-12-20\"}");
        send(get("/api/v1/tasks"), ta, null).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].title").value("Read chapter 3")).andExpect(jsonPath("$[0].status").value("todo")).andExpect(jsonPath("$[0].dueDate").value("2026-12-20"));
        send(patch("/api/v1/tasks/" + id), ta, "{\"status\":\"in_progress\",\"priority\":\"urgent\"}").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("in_progress")).andExpect(jsonPath("$.priority").value("urgent"));
        send(post("/api/v1/tasks/" + id + "/complete"), ta, null).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("done")).andExpect(jsonPath("$.completedAt").isNotEmpty());
        send(patch("/api/v1/tasks/" + id), ta, "{\"status\":\"todo\"}").andExpect(jsonPath("$.completedAt").isEmpty());
        send(patch("/api/v1/tasks/" + id), ta, "{\"dueDate\":\"\"}").andExpect(jsonPath("$.dueDate").isEmpty());
        send(delete("/api/v1/tasks/" + id), ta, null).andExpect(status().isNoContent());
        send(get("/api/v1/tasks"), ta, null).andExpect(jsonPath("$.length()").value(0));
    }

    @Test void taskCreateWithClientIdIsIdempotentAndIdsCannotBeStolen() throws Exception {
        String id = UUID.randomUUID().toString();
        String body = "{\"id\":\"" + id + "\",\"title\":\"imported\",\"status\":\"done\",\"priority\":\"low\"}";
        send(post("/api/v1/tasks"), ta, body).andExpect(status().isCreated()).andExpect(jsonPath("$.id").value(id)).andExpect(jsonPath("$.status").value("done")).andExpect(jsonPath("$.completedAt").isNotEmpty());
        send(post("/api/v1/tasks"), ta, body).andExpect(status().isOk());
        send(get("/api/v1/tasks"), ta, null).andExpect(jsonPath("$.length()").value(1));
        send(post("/api/v1/tasks"), tb, body).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ID_TAKEN"));
        send(get("/api/v1/tasks"), tb, null).andExpect(jsonPath("$.length()").value(0));
    }

    @Test void dueTimeNeedsADateAndIsClearedWithIt() throws Exception {
        send(post("/api/v1/tasks"), ta, "{\"title\":\"t\",\"dueTime\":\"09:30\"}").andExpect(status().isBadRequest());           // time without a date
        String id = createTask(ta, "{\"title\":\"Submit form\",\"dueDate\":\"2026-12-20\",\"dueTime\":\"09:30\"}");
        send(get("/api/v1/tasks"), ta, null).andExpect(jsonPath("$[0].dueDate").value("2026-12-20")).andExpect(jsonPath("$[0].dueTime").value("09:30"));
        send(patch("/api/v1/tasks/" + id), ta, "{\"dueTime\":\"18:05\"}").andExpect(jsonPath("$.dueTime").value("18:05")).andExpect(jsonPath("$.dueDate").value("2026-12-20"));
        send(patch("/api/v1/tasks/" + id), ta, "{\"dueTime\":\"\"}").andExpect(jsonPath("$.dueTime").isEmpty()).andExpect(jsonPath("$.dueDate").value("2026-12-20"));
        send(patch("/api/v1/tasks/" + id), ta, "{\"dueTime\":\"07:00\"}").andExpect(status().isOk());
        send(patch("/api/v1/tasks/" + id), ta, "{\"dueDate\":\"\"}").andExpect(jsonPath("$.dueDate").isEmpty()).andExpect(jsonPath("$.dueTime").isEmpty());   // clearing the date clears the time
        for (String bad : new String[] {"24:00", "9:30", "12:60", "noon"})
            send(patch("/api/v1/tasks/" + id), ta, "{\"dueTime\":\"" + bad + "\"}").andExpect(status().isBadRequest());
    }

    @Test void taskValidation() throws Exception {
        for (String bad : new String[] {"{\"title\":\"\"}", "{\"title\":\"   \"}", "{\"title\":\"" + "x".repeat(121) + "\"}", "{\"title\":\"ok\",\"description\":\"" + "d".repeat(1001) + "\"}",
                "{\"title\":\"ok\",\"priority\":\"critical\"}", "{\"title\":\"ok\",\"dueDate\":\"2026-02-30\"}", "{\"title\":\"ok\",\"dueDate\":\"tomorrow\"}", "{}"})
            send(post("/api/v1/tasks"), ta, bad).andExpect(status().isBadRequest());
        String id = createTask(ta, "{\"title\":\"ok\"}");
        send(patch("/api/v1/tasks/" + id), ta, "{\"status\":\"finished\"}").andExpect(status().isBadRequest());
    }

    @Test void tasksAreOwnedByTheirUser() throws Exception {
        String id = createTask(ta, "{\"title\":\"private\"}");
        send(get("/api/v1/tasks"), tb, null).andExpect(jsonPath("$.length()").value(0));
        send(patch("/api/v1/tasks/" + id), tb, "{\"title\":\"hacked\"}").andExpect(status().isNotFound());
        send(post("/api/v1/tasks/" + id + "/complete"), tb, null).andExpect(status().isNotFound());
        send(delete("/api/v1/tasks/" + id), tb, null).andExpect(status().isNotFound());
        send(get("/api/v1/tasks"), ta, null).andExpect(jsonPath("$[0].title").value("private")).andExpect(jsonPath("$[0].status").value("todo"));
    }

    @Test void taskLimit() throws Exception {
        for (int i = 0; i < 500; i++) jdbc.update("insert into tasks (id, user_id, title) values (?, ?::uuid, 't')", UUID.randomUUID(), idA);
        send(post("/api/v1/tasks"), ta, "{\"title\":\"one too many\"}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("TASK_LIMIT"));
        createTask(tb, "{\"title\":\"other users unaffected\"}");
    }

    @Test void dataEndpointsNeedLogin() throws Exception {
        for (String url : new String[] {"/api/v1/tasks", "/api/v1/study-sessions/history", "/api/v1/typing/history", "/api/v1/typing/statistics", "/api/v1/users/me/statistics"})
            mvc.perform(get(url)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/tasks").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"x\"}")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/typing/attempts").contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
    }

    // ---- study sessions ----

    String session(String type, Instant start, int seconds, int duration, boolean completed) {
        return "{\"sessionType\":\"" + type + "\",\"startedAt\":\"" + start + "\",\"endedAt\":\"" + start.plusSeconds(seconds) + "\",\"durationSeconds\":" + duration + ",\"completed\":" + completed + "}";
    }

    long totalSeconds(String userId) { return jdbc.queryForObject("select total_study_seconds from user_profiles where user_id = ?::uuid", Long.class, userId); }

    @Test void studySessionIsIdempotentAndCountsFocusOnce() throws Exception {
        Instant start = Instant.now().minus(2, ChronoUnit.HOURS).truncatedTo(ChronoUnit.SECONDS);
        String body = session("focus", start, 1500, 1500, true);
        send(post("/api/v1/study-sessions"), ta, body).andExpect(status().isCreated());
        send(post("/api/v1/study-sessions"), ta, body).andExpect(status().isOk());
        assertEquals(1500, totalSeconds(idA));
        assertEquals(1, jdbc.queryForObject("select count(*) from study_sessions", Integer.class));
        // breaks and the stopwatch do not add to total study time
        send(post("/api/v1/study-sessions"), ta, session("short_break", start.plusSeconds(1600), 300, 300, true)).andExpect(status().isCreated());
        send(post("/api/v1/study-sessions"), ta, session("stopwatch", start.plusSeconds(1700), 200, 200, true)).andExpect(status().isCreated());
        assertEquals(1500, totalSeconds(idA));
        // a focus session stopped early still counts the time actually studied (here 20 of 25 minutes), and so does a later finished one
        send(post("/api/v1/study-sessions"), ta, session("focus", start.plusSeconds(2000), 1300, 1200, false)).andExpect(status().isCreated());
        assertEquals(2700, totalSeconds(idA));
        send(post("/api/v1/study-sessions"), ta, session("focus", start.plusSeconds(2000), 1300, 1200, false)).andExpect(status().isOk());   // a retry adds nothing
        assertEquals(2700, totalSeconds(idA));
        assertEquals(0, totalSeconds(idB));
    }

    @Test void studySessionValidation() throws Exception {
        Instant start = Instant.now().minus(1, ChronoUnit.HOURS).truncatedTo(ChronoUnit.SECONDS);
        send(post("/api/v1/study-sessions"), ta, session("focus", start, 600, 900, true)).andExpect(status().isBadRequest());                       // longer than the wall-clock span
        send(post("/api/v1/study-sessions"), ta, session("focus", start, 600, 540, true)).andExpect(status().isCreated());                         // shorter is fine (paused)
        send(post("/api/v1/study-sessions"), ta, session("yoga", start, 600, 600, true)).andExpect(status().isBadRequest());
        send(post("/api/v1/study-sessions"), ta, session("focus", Instant.now().plus(1, ChronoUnit.HOURS), 600, 600, true)).andExpect(status().isBadRequest());   // future
        send(post("/api/v1/study-sessions"), ta, session("focus", start, -60, 0, true)).andExpect(status().isBadRequest());                       // ends before it starts
        send(post("/api/v1/study-sessions"), ta, session("focus", start, 600, -1, true)).andExpect(status().isBadRequest());
        send(post("/api/v1/study-sessions"), ta, "{\"sessionType\":\"focus\"}").andExpect(status().isBadRequest());
        assertEquals(540, totalSeconds(idA));
    }

    @Test void studyHistoryIsNewestFirstAndPrivate() throws Exception {
        Instant t = Instant.now().minus(5, ChronoUnit.HOURS).truncatedTo(ChronoUnit.SECONDS);
        for (int i = 0; i < 3; i++) send(post("/api/v1/study-sessions"), ta, session("focus", t.plus(i, ChronoUnit.HOURS), 600, 600, true)).andExpect(status().isCreated());
        send(post("/api/v1/study-sessions"), tb, session("focus", t, 300, 300, true)).andExpect(status().isCreated());
        send(get("/api/v1/study-sessions/history"), ta, null).andExpect(jsonPath("$.length()").value(3))
            .andExpect(jsonPath("$[0].startedAt").value(t.plus(2, ChronoUnit.HOURS).toString())).andExpect(jsonPath("$[2].startedAt").value(t.toString()));
        send(get("/api/v1/study-sessions/history?limit=1"), ta, null).andExpect(jsonPath("$.length()").value(1));
        send(get("/api/v1/study-sessions/history?before=" + t.plus(1, ChronoUnit.HOURS)), ta, null).andExpect(jsonPath("$.length()").value(1));
        send(get("/api/v1/study-sessions/history"), tb, null).andExpect(jsonPath("$.length()").value(1));
    }

    // ---- typing ----

    String attempt(UUID id, String mode, String diff, String lang, int dur, String raw, String net, String acc, String cpm, int ok, int bad, int errs) {
        return "{\"clientAttemptId\":\"" + id + "\",\"mode\":\"" + mode + "\",\"difficulty\":\"" + diff + "\",\"language\":" + (lang == null ? "null" : "\"" + lang + "\"") + ",\"durationSeconds\":" + dur
            + ",\"rawWpm\":" + raw + ",\"netWpm\":" + net + ",\"accuracy\":" + acc + ",\"cpm\":" + cpm + ",\"correctCharacters\":" + ok + ",\"incorrectCharacters\":" + bad + ",\"errors\":" + errs + ",\"consistency\":88.5}";
    }
    String clean(UUID id) { return attempt(id, "paragraph", "beginner", null, 60, "60", "60", "100", "300", 300, 0, 0); }

    @Test void typingAttemptIsIdempotentAndPerUser() throws Exception {
        UUID id = UUID.randomUUID();
        send(post("/api/v1/typing/attempts"), ta, clean(id)).andExpect(status().isCreated()).andExpect(jsonPath("$.netWpm").value(60.0));
        send(post("/api/v1/typing/attempts"), ta, clean(id)).andExpect(status().isOk());
        send(post("/api/v1/typing/attempts"), tb, clean(id)).andExpect(status().isCreated());   // same client id, different user
        send(get("/api/v1/typing/history"), ta, null).andExpect(jsonPath("$.length()").value(1));
        send(get("/api/v1/typing/history"), tb, null).andExpect(jsonPath("$.length()").value(1));
    }

    @Test void typingResultWithErrorsAcceptedAndRounding() throws Exception {
        send(post("/api/v1/typing/attempts"), ta, attempt(UUID.randomUUID(), "sentence", "advanced", null, 60, "60", "40", "96", "280", 280, 20, 25)).andExpect(status().isCreated());
        // duration is rounded to whole seconds by the client: 30.4 s of typing arrives as 30 s
        send(post("/api/v1/typing/attempts"), ta, attempt(UUID.randomUUID(), "time", "beginner", null, 30, "58.5", "58.5", "100", "292.5", 146, 0, 0).replace("58.5", "57.7").replace("292.5", "288.5")).andExpect(status().isCreated());
    }

    @Test void impossibleOrInconsistentTypingResultsRejected() throws Exception {
        String[] bad = {
            attempt(UUID.randomUUID(), "paragraph", "beginner", null, 60, "60", "120", "100", "300", 300, 0, 0),    // net far above what the characters allow
            attempt(UUID.randomUUID(), "paragraph", "beginner", null, 60, "200", "200", "100", "300", 300, 0, 0),   // raw does not match characters
            attempt(UUID.randomUUID(), "paragraph", "beginner", null, 60, "60", "60", "100", "900", 300, 0, 0),     // cpm does not match
            attempt(UUID.randomUUID(), "paragraph", "beginner", null, 1, "999", "999", "100", "60000", 5000, 0, 0), // absurd speed
            attempt(UUID.randomUUID(), "paragraph", "beginner", null, 60, "60", "60", "100", "300", 0, 0, 0),       // nothing typed
            attempt(UUID.randomUUID(), "paragraph", "beginner", null, 60, "60", "40", "100", "280", 280, 20, 20),   // errors but 100% accuracy
            attempt(UUID.randomUUID(), "paragraph", "beginner", null, 60, "60", "40", "96", "280", 280, 20, 5),     // fewer errors than wrong characters
            attempt(UUID.randomUUID(), "time", "beginner", null, 45, "60", "60", "100", "300", 225, 0, 0),         // time mode is 30 s
            attempt(UUID.randomUUID(), "paragraph", "programming", null, 60, "60", "60", "100", "300", 300, 0, 0), // programming needs a language
            attempt(UUID.randomUUID(), "paragraph", "beginner", "java", 60, "60", "60", "100", "300", 300, 0, 0),  // language only for programming
            attempt(UUID.randomUUID(), "word", "programming", "java", 60, "60", "60", "100", "300", 300, 0, 0),    // no word mode for programming
            attempt(UUID.randomUUID(), "custom", "beginner", null, 60, "60", "60", "100", "300", 300, 0, 0),       // custom text is out
            attempt(UUID.randomUUID(), "paragraph", "beginner", null, 60, "60", "60", "101", "300", 300, 0, 0),
        };
        for (String b : bad) send(post("/api/v1/typing/attempts"), ta, b).andExpect(status().isBadRequest());
        send(get("/api/v1/typing/history"), ta, null).andExpect(jsonPath("$.length()").value(0));
    }

    @Test void typingStatisticsAndUserStatistics() throws Exception {
        send(post("/api/v1/typing/attempts"), ta, clean(UUID.randomUUID())).andExpect(status().isCreated());
        send(post("/api/v1/typing/attempts"), ta, attempt(UUID.randomUUID(), "paragraph", "beginner", null, 60, "60", "40", "96", "280", 280, 20, 25)).andExpect(status().isCreated());
        send(post("/api/v1/typing/attempts"), ta, attempt(UUID.randomUUID(), "paragraph", "programming", "python", 60, "30", "30", "100", "150", 150, 0, 0)).andExpect(status().isCreated());
        send(get("/api/v1/typing/statistics"), ta, null).andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[?(@.difficulty=='beginner')].attempts").value(2)).andExpect(jsonPath("$[?(@.difficulty=='beginner')].bestNetWpm").value(60.0))
            .andExpect(jsonPath("$[?(@.difficulty=='beginner')].averageNetWpm").value(50.0));
        send(get("/api/v1/typing/statistics"), tb, null).andExpect(jsonPath("$.length()").value(0));

        createTask(ta, "{\"title\":\"one\"}"); String two = createTask(ta, "{\"title\":\"two\"}");
        send(post("/api/v1/tasks/" + two + "/complete"), ta, null);
        Instant start = Instant.now().minus(1, ChronoUnit.HOURS).truncatedTo(ChronoUnit.SECONDS);
        send(post("/api/v1/study-sessions"), ta, session("focus", start, 1500, 1500, true));
        send(get("/api/v1/users/me/statistics"), ta, null).andExpect(status().isOk()).andExpect(jsonPath("$.totalStudySeconds").value(1500)).andExpect(jsonPath("$.completedFocusSessions").value(1))
            .andExpect(jsonPath("$.tasksOpen").value(1)).andExpect(jsonPath("$.tasksDone").value(1)).andExpect(jsonPath("$.typingAttempts").value(3)).andExpect(jsonPath("$.bestNetWpm").value(60.0));
        send(get("/api/v1/users/me/statistics"), tb, null).andExpect(jsonPath("$.typingAttempts").value(0)).andExpect(jsonPath("$.tasksOpen").value(0));
    }
}
