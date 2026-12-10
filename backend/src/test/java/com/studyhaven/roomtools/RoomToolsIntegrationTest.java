package com.studyhaven.roomtools;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.studyhaven.timer.SharedTimerService;
import java.lang.reflect.Type;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.converter.MappingJackson2MessageConverter;
import org.springframework.messaging.simp.stomp.*;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RoomToolsIntegrationTest {
    /** A clock the test can move forward, so a 25-minute focus phase can be checked without waiting. */
    static class MovableClock extends Clock {
        final AtomicReference<Instant> now = new AtomicReference<>(Instant.now());
        void advance(Duration d) { now.updateAndGet(t -> t.plus(d)); }
        @Override public ZoneId getZone() { return ZoneId.of("UTC"); }
        @Override public Clock withZone(ZoneId z) { return this; }
        @Override public Instant instant() { return now.get(); }
    }
    @TestConfiguration static class Cfg { @Bean @Primary MovableClock movableClock() { return new MovableClock(); } }

    @LocalServerPort int port;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired MovableClock clock;
    @Autowired SharedTimerService timerService;
    final Map<String, String> tok = new HashMap<>(), ids = new HashMap<>();
    final List<WebSocketStompClient> clients = new ArrayList<>();
    String room;

    @BeforeEach void setUp() throws Exception {
        jdbc.update("delete from users");
        for (String n : new String[] {"a", "b", "c"}) {
            String body = "{\"email\":\"" + n + "@x.com\",\"username\":\"user_" + n + "\",\"password\":\"secret123\"}";
            mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(body).with(r -> { r.setRemoteAddr("10.4." + (int) (Math.random() * 250) + "." + (int) (Math.random() * 250)); return r; })).andExpect(status().isCreated());
            jdbc.update("update users set email_verified = true where email = ?", n + "@x.com");
            JsonNode res = json.readTree(mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"" + n + "@x.com\",\"password\":\"secret123\"}")).andReturn().getResponse().getContentAsString());
            tok.put(n, res.get("accessToken").asText()); ids.put(n, res.at("/user/id").asText());
        }
        room = json.readTree(call(post("/api/v1/rooms"), "a", "{\"name\":\"Tools\",\"type\":\"public\",\"maximumMembers\":5}")).get("id").asText();
        call(post("/api/v1/rooms/" + room + "/join"), "b", null);   // c stays outside
    }
    @AfterEach void tearDown() { clients.forEach(WebSocketStompClient::stop); }

    String call(MockHttpServletRequestBuilder b, String who, String body) throws Exception { return s(b, who, body).andReturn().getResponse().getContentAsString(); }
    ResultActions s(MockHttpServletRequestBuilder b, String who, String body) throws Exception {
        b.header("Authorization", "Bearer " + tok.get(who));
        if (body != null) b.contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(b);
    }
    String t(String path) { return "/api/v1/rooms/" + room + path; }
    static final String START = "{\"focusMin\":25,\"shortMin\":5,\"longMin\":15,\"sessions\":8,\"shortEvery\":1,\"longEvery\":4}";

    // ---- live connection helper ----
    class Conn extends StompSessionHandlerAdapter {
        StompSession session; final BlockingQueue<Map<String, Object>> events = new LinkedBlockingQueue<>();
        @Override public Type getPayloadType(StompHeaders h) { return Map.class; }
        @SuppressWarnings("unchecked") @Override public void handleFrame(StompHeaders h, Object p) { events.add((Map<String, Object>) p); }
        Map<String, Object> next(String type) throws Exception {
            long end = System.currentTimeMillis() + 5000;
            while (System.currentTimeMillis() < end) { Map<String, Object> m = events.poll(200, TimeUnit.MILLISECONDS); if (m != null && type.equals(m.get("type"))) return m; }
            fail("no " + type + " event arrived"); return null;
        }
        boolean quiet(String type, long ms) throws Exception {
            long end = System.currentTimeMillis() + ms;
            while (System.currentTimeMillis() < end) { Map<String, Object> m = events.poll(100, TimeUnit.MILLISECONDS); if (m != null && type.equals(m.get("type"))) return false; }
            return true;
        }
        void drain() { events.clear(); }
    }
    Conn live(String who) throws Exception {
        WebSocketStompClient c = new WebSocketStompClient(new StandardWebSocketClient());
        MappingJackson2MessageConverter conv = new MappingJackson2MessageConverter(); conv.setObjectMapper(json); c.setMessageConverter(conv);
        clients.add(c);
        WebSocketHttpHeaders h = new WebSocketHttpHeaders(); h.setOrigin("http://localhost:5173");
        StompHeaders sh = new StompHeaders(); sh.add("Authorization", "Bearer " + tok.get(who));
        Conn conn = new Conn();
        conn.session = c.connectAsync("ws://localhost:" + port + "/ws", h, sh, conn).get(5, TimeUnit.SECONDS);
        conn.session.subscribe("/user/queue/notifications", conn);
        conn.session.subscribe("/topic/rooms/" + room, conn);
        conn.next("room.state");
        return conn;
    }
    int sessions(String who) { return jdbc.queryForObject("select count(*) from study_sessions where user_id = ?::uuid and room_id = ?::uuid", Integer.class, ids.get(who), room); }
    Integer focusSeconds(String who) { return jdbc.queryForObject("select coalesce(sum(duration_seconds),0) from study_sessions where user_id = ?::uuid and room_id = ?::uuid", Integer.class, ids.get(who), room); }
    Integer total(String who) { return jdbc.queryForObject("select total_study_seconds::int from user_profiles where user_id = ?::uuid", Integer.class, ids.get(who)); }

    // ================= shared timer =================

    @Test void timerNeedsMembershipAndStartsIdle() throws Exception {
        s(get(t("/timer")), "c", null).andExpect(status().isNotFound());
        s(post(t("/timer/start")), "c", START).andExpect(status().isNotFound());
        s(get(t("/timer")), "a", null).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("idle")).andExpect(jsonPath("$.config.focusMin").value(25)).andExpect(jsonPath("$.serverNow").isNotEmpty());
        mvc.perform(get(t("/timer"))).andExpect(status().isUnauthorized());
    }

    @Test void anyMemberControlsTheTimerAndEveryoneIsTold() throws Exception {
        Conn watcher = live("a");
        s(post(t("/timer/start")), "b", START).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("running")).andExpect(jsonPath("$.phase").value("focus")).andExpect(jsonPath("$.controlledBy.username").value("user_b"));
        Map<?, ?> p = (Map<?, ?>) watcher.next("timer.state.updated").get("payload");
        assertEquals("running", p.get("status"));
        s(post(t("/timer/start")), "a", START).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("TIMER_ACTIVE"));
        s(post(t("/timer/resume")), "a", null).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("NOT_PAUSED"));
        clock.advance(Duration.ofMinutes(3));
        s(post(t("/timer/pause")), "a", null).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("paused")).andExpect(jsonPath("$.elapsedBeforeMs").value(180000)).andExpect(jsonPath("$.controlledBy.username").value("user_a"));
        s(post(t("/timer/pause")), "b", null).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("NOT_RUNNING"));
        clock.advance(Duration.ofMinutes(30));      // paused time does not count
        s(post(t("/timer/resume")), "b", null).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("running")).andExpect(jsonPath("$.elapsedBeforeMs").value(180000));
        s(post(t("/timer/reset")), "a", null).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("idle"));
        s(post(t("/timer/start")), "c", START).andExpect(status().isNotFound());
    }

    @Test void startValidatesTheLengths() throws Exception {
        s(post(t("/timer/start")), "a", START.replace("\"focusMin\":25", "\"focusMin\":0")).andExpect(status().isBadRequest());
        s(post(t("/timer/start")), "a", START.replace("\"sessions\":8", "\"sessions\":100")).andExpect(status().isBadRequest());
        s(post(t("/timer/start")), "a", "{}").andExpect(status().isBadRequest());
        s(get(t("/timer")), "a", null).andExpect(jsonPath("$.status").value("idle"));
    }

    @Test void phasesAdvanceOnTheServerClock() throws Exception {
        s(post(t("/timer/start")), "a", START).andExpect(status().isOk());
        clock.advance(Duration.ofMinutes(25).plusSeconds(10));
        s(get(t("/timer")), "b", null).andExpect(jsonPath("$.phase").value("short")).andExpect(jsonPath("$.status").value("running")).andExpect(jsonPath("$.focusDone").value(1)).andExpect(jsonPath("$.elapsedBeforeMs").value(0));
        clock.advance(Duration.ofMinutes(5));
        s(get(t("/timer")), "b", null).andExpect(jsonPath("$.phase").value("focus"));
    }

    @Test void aRunFinishesAfterTheLastFocusSession() throws Exception {
        s(post(t("/timer/start")), "a", "{\"focusMin\":10,\"shortMin\":2,\"longMin\":5,\"sessions\":2,\"shortEvery\":1,\"longEvery\":2}").andExpect(status().isOk());
        clock.advance(Duration.ofMinutes(60));
        s(get(t("/timer")), "a", null).andExpect(jsonPath("$.status").value("completed")).andExpect(jsonPath("$.focusDone").value(2));
        s(post(t("/timer/start")), "b", START).andExpect(status().isOk());   // a new run can start after one completes
    }

    @Test void theServerAdvancesAPhaseByItselfAndTellsTheRoom() throws Exception {
        Conn watcher = live("a");
        s(post(t("/timer/start")), "a", START).andExpect(status().isOk());
        watcher.next("timer.state.updated"); watcher.drain();
        // make the phase end one second from now on the real clock, then let the server wake itself
        jdbc.update("update shared_timer_sessions set started_at = now() - interval '25 minutes' + interval '1 second', phase_started_at = now() - interval '25 minutes' + interval '1 second' where room_id = ?::uuid", room);
        jdbc.update("update shared_timer_sessions set ends_at = started_at + interval '25 minutes' where room_id = ?::uuid", room);
        clock.now.set(Instant.now());
        timerService.resumeAfterRestart();   // schedules a wake-up about a second away
        clock.advance(Duration.ofSeconds(3));  // by then the phase is over on the server clock
        Map<?, ?> p = (Map<?, ?>) watcher.next("timer.state.updated").get("payload");
        assertEquals("short", p.get("phase"));
    }

    @Test void aRunningTimerSurvivesARestart() throws Exception {
        s(post(t("/timer/start")), "a", START).andExpect(status().isOk());
        clock.advance(Duration.ofMinutes(26));
        timerService.resumeAfterRestart();   // what the server does when it starts up
        s(get(t("/timer")), "a", null).andExpect(jsonPath("$.phase").value("short"));
    }

    // ---- study time earned in the room ----

    @Test void everyoneLiveInTheRoomEarnsTheFullFocusSession() throws Exception {
        live("a"); live("b");
        s(post(t("/timer/start")), "a", START).andExpect(status().isOk());
        clock.advance(Duration.ofMinutes(25).plusSeconds(5));
        s(get(t("/timer")), "a", null).andExpect(jsonPath("$.phase").value("short"));
        for (String who : new String[] {"a", "b"}) {
            assertEquals(1, sessions(who)); assertEquals(1500, focusSeconds(who)); assertEquals(1500, total(who));
            assertEquals(25 + 10, jdbc.queryForObject("select xp from user_profiles where user_id = ?::uuid", Long.class, ids.get(who)));   // room focus time earns like any other
            assertEquals(1, jdbc.queryForObject("select count(*) from study_sessions where user_id = ?::uuid and completed and session_type = 'focus'", Integer.class, ids.get(who)));
        }
        assertEquals(0, sessions("c"));
        // the 5-minute break earns nothing
        clock.advance(Duration.ofMinutes(5));
        s(get(t("/timer")), "a", null).andExpect(jsonPath("$.phase").value("focus"));
        assertEquals(1, sessions("a"));
    }

    @Test void resettingKeepsTheTimeStudiedAsAnUnfinishedSession() throws Exception {
        live("a");
        s(post(t("/timer/start")), "b", START).andExpect(status().isOk());
        clock.advance(Duration.ofMinutes(10));
        s(post(t("/timer/reset")), "b", null).andExpect(status().isOk());
        assertEquals(600, focusSeconds("a")); assertEquals(600, total("a"));
        assertEquals(0, jdbc.queryForObject("select count(*) from study_sessions where user_id = ?::uuid and completed", Integer.class, ids.get("a")));
        assertEquals(0, sessions("b"));    // b was not live in the room, so earned nothing
    }

    @Test void pausedTimeIsNotCounted() throws Exception {
        live("a");
        s(post(t("/timer/start")), "a", START);
        clock.advance(Duration.ofMinutes(5));
        s(post(t("/timer/pause")), "a", null);
        clock.advance(Duration.ofMinutes(20));
        s(post(t("/timer/resume")), "a", null);
        clock.advance(Duration.ofMinutes(5));
        s(post(t("/timer/reset")), "a", null);
        assertEquals(600, focusSeconds("a"));
    }

    @Test void leavingStopsYourTimeAndLateArrivalsEarnFromWhenTheyArrive() throws Exception {
        live("a"); live("b");
        s(post(t("/timer/start")), "a", START);
        clock.advance(Duration.ofMinutes(4));
        s(post("/api/v1/rooms/" + room + "/leave"), "b", null).andExpect(status().isNoContent());
        Thread.sleep(300);
        assertEquals(240, focusSeconds("b"));
        assertEquals(0, jdbc.queryForObject("select count(*) from study_sessions where user_id = ?::uuid and completed", Integer.class, ids.get("b")));
        clock.advance(Duration.ofMinutes(6));
        s(post(t("/timer/reset")), "a", null);
        assertEquals(600, focusSeconds("a"));
        assertEquals(240, focusSeconds("b"));   // b earned nothing after leaving
    }

    // ================= shared tasks =================

    String task(String who, String body) throws Exception { return call(post(t("/tasks")), who, body); }

    @Test void roomTasksWork() throws Exception {
        s(get(t("/tasks")), "c", null).andExpect(status().isNotFound());
        s(post(t("/tasks")), "c", "{\"title\":\"x\"}").andExpect(status().isNotFound());
        Conn watcher = live("a");
        String id = json.readTree(s(post(t("/tasks")), "b", "{\"title\":\"  Read ch. 3 \",\"priority\":\"high\",\"assignedTo\":\"" + ids.get("a") + "\"}").andExpect(status().isCreated())
            .andExpect(jsonPath("$.title").value("Read ch. 3")).andExpect(jsonPath("$.priority").value("high")).andExpect(jsonPath("$.status").value("todo"))
            .andExpect(jsonPath("$.createdBy.username").value("user_b")).andExpect(jsonPath("$.assignedTo.username").value("user_a")).andReturn().getResponse().getContentAsString()).get("id").asText();
        Map<?, ?> p = (Map<?, ?>) watcher.next("task.updated").get("payload");
        assertEquals("created", p.get("action"));
        s(post(t("/tasks")), "a", "{\"title\":\"x\",\"assignedTo\":\"" + ids.get("c") + "\"}").andExpect(status().isBadRequest());   // c is not in the room
        s(post(t("/tasks")), "a", "{\"title\":\"   \"}").andExpect(status().isBadRequest());
        s(patch(t("/tasks/" + id)), "a", "{\"status\":\"in_progress\",\"assignedTo\":\"00000000-0000-0000-0000-000000000000\"}").andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("in_progress")).andExpect(jsonPath("$.assignedTo").doesNotExist());
        s(post(t("/tasks/" + id + "/complete")), "a", null).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("done")).andExpect(jsonPath("$.completedAt").isNotEmpty());
        s(get(t("/tasks")), "b", null).andExpect(jsonPath("$.length()").value(1));
        // room tasks never leak into the personal list
        s(get("/api/v1/tasks"), "a", null).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
    }

    @Test void taskIdsAreIdempotentAndLimited() throws Exception {
        String id = UUID.randomUUID().toString();
        s(post(t("/tasks")), "a", "{\"id\":\"" + id + "\",\"title\":\"one\"}").andExpect(status().isCreated());
        s(post(t("/tasks")), "b", "{\"id\":\"" + id + "\",\"title\":\"two\"}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ID_TAKEN"));
        for (int i = 1; i < 100; i++) s(post(t("/tasks")), "a", "{\"title\":\"t" + i + "\"}").andExpect(status().isCreated());
        s(post(t("/tasks")), "a", "{\"title\":\"too many\"}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("TASK_LIMIT"));
    }

    @Test void onlyTheHostOrCreatorDeletesATask() throws Exception {
        call(post("/api/v1/rooms/" + room + "/join"), "c", null);
        String byB = json.readTree(task("b", "{\"title\":\"b's\"}")).get("id").asText();
        s(delete(t("/tasks/" + byB)), "c", null).andExpect(status().isForbidden());
        s(delete(t("/tasks/" + byB)), "b", null).andExpect(status().isNoContent());
        String byC = json.readTree(task("c", "{\"title\":\"c's\"}")).get("id").asText();
        s(delete(t("/tasks/" + byC)), "b", null).andExpect(status().isForbidden());
        Conn w = live("b");
        s(delete(t("/tasks/" + byC)), "a", null).andExpect(status().isNoContent());   // a is the host
        Map<?, ?> p = (Map<?, ?>) w.next("task.updated").get("payload");
        assertEquals("deleted", p.get("action"));
        s(get(t("/tasks")), "a", null).andExpect(jsonPath("$.length()").value(0));
    }

    @Test void leavingClearsYourAssignments() throws Exception {
        String id = json.readTree(task("a", "{\"title\":\"mine\",\"assignedTo\":\"" + ids.get("b") + "\"}")).get("id").asText();
        s(post("/api/v1/rooms/" + room + "/leave"), "b", null).andExpect(status().isNoContent());
        s(get(t("/tasks")), "a", null).andExpect(jsonPath("$[0].assignedTo").doesNotExist());
    }

    // ================= chat =================

    @Test void chatSendsListsAndStoresPlainText() throws Exception {
        s(get(t("/messages")), "c", null).andExpect(status().isNotFound());
        s(post(t("/messages")), "c", "{\"message\":\"hi\"}").andExpect(status().isNotFound());
        Conn w = live("a");
        s(post(t("/messages")), "b", "{\"message\":\"  hello <b>there</b>  \"}").andExpect(status().isCreated()).andExpect(jsonPath("$.message").value("hello <b>there</b>")).andExpect(jsonPath("$.sender.username").value("user_b"));
        Map<?, ?> p = (Map<?, ?>) w.next("chat.message").get("payload");
        assertEquals("created", p.get("action"));
        s(post(t("/messages")), "a", "{\"message\":\"second\"}").andExpect(status().isCreated());
        s(get(t("/messages")), "a", null).andExpect(jsonPath("$.length()").value(2)).andExpect(jsonPath("$[0].message").value("hello <b>there</b>")).andExpect(jsonPath("$[1].message").value("second"));
        s(post(t("/messages")), "a", "{\"message\":\"   \"}").andExpect(status().isBadRequest());
        s(post(t("/messages")), "a", "{\"message\":\"" + "x".repeat(501) + "\"}").andExpect(status().isBadRequest());
        s(post(t("/messages")), "a", "{\"message\":\"" + "x".repeat(500) + "\"}").andExpect(status().isCreated());
    }

    @Test void chatKeepsTheLast200() throws Exception {
        for (int i = 0; i < 205; i++) {
            s(post(t("/messages")), i % 2 == 0 ? "a" : "b", "{\"message\":\"m" + i + "\"}").andExpect(status().isCreated());
            if (i % 7 == 6) clock.advance(Duration.ofSeconds(11));   // stay under the rate limit
        }
        s(get(t("/messages")), "a", null).andExpect(jsonPath("$.length()").value(200)).andExpect(jsonPath("$[0].message").value("m5")).andExpect(jsonPath("$[199].message").value("m204"));
    }

    @Test void chatDeletePermissions() throws Exception {
        call(post("/api/v1/rooms/" + room + "/join"), "c", null);
        String byB = json.readTree(call(post(t("/messages")), "b", "{\"message\":\"b says\"}")).get("id").asText();
        s(delete(t("/messages/" + byB)), "c", null).andExpect(status().isForbidden());
        Conn w = live("c");
        s(delete(t("/messages/" + byB)), "a", null).andExpect(status().isNoContent());   // host
        Map<?, ?> p = (Map<?, ?>) w.next("chat.message").get("payload");
        assertEquals("deleted", p.get("action")); assertEquals(byB, p.get("id"));
        String byC = json.readTree(call(post(t("/messages")), "c", "{\"message\":\"c says\"}")).get("id").asText();
        s(delete(t("/messages/" + byC)), "c", null).andExpect(status().isNoContent());   // sender
        s(get(t("/messages")), "a", null).andExpect(jsonPath("$.length()").value(0));
    }

    @Test void chatIsRateLimited() throws Exception {
        for (int i = 0; i < 8; i++) s(post(t("/messages")), "a", "{\"message\":\"m" + i + "\"}").andExpect(status().isCreated());
        s(post(t("/messages")), "a", "{\"message\":\"too fast\"}").andExpect(status().isTooManyRequests());
        clock.advance(Duration.ofSeconds(11));
        s(post(t("/messages")), "a", "{\"message\":\"ok again\"}").andExpect(status().isCreated());
    }
}
