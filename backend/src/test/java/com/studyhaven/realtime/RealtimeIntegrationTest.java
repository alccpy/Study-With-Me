package com.studyhaven.realtime;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.lang.reflect.Type;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.converter.MappingJackson2MessageConverter;
import org.springframework.messaging.simp.stomp.*;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RealtimeIntegrationTest {
    @LocalServerPort int port;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired JwtEncoder encoder;
    final Map<String, String> tok = new HashMap<>(), ids = new HashMap<>();
    final List<WebSocketStompClient> clients = new ArrayList<>();
    String room;

    @BeforeEach void setUp() throws Exception {
        jdbc.update("delete from users");
        for (String n : new String[] {"a", "b", "c"}) {
            String body = "{\"email\":\"" + n + "@x.com\",\"username\":\"user_" + n + "\",\"password\":\"secret123\"}";
            mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(body).with(r -> { r.setRemoteAddr("10.3." + (int) (Math.random() * 250) + "." + (int) (Math.random() * 250)); return r; })).andExpect(status().isCreated());
            jdbc.update("update users set email_verified = true where email = ?", n + "@x.com");
            JsonNode res = json.readTree(mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"" + n + "@x.com\",\"password\":\"secret123\"}")).andReturn().getResponse().getContentAsString());
            tok.put(n, res.get("accessToken").asText()); ids.put(n, res.at("/user/id").asText());
        }
        room = json.readTree(rest(post("/api/v1/rooms"), "a", "{\"name\":\"Live\",\"type\":\"public\",\"maximumMembers\":4}")).get("id").asText();
        rest(post("/api/v1/rooms/" + room + "/join"), "b", null);
    }
    @AfterEach void tearDown() { clients.forEach(WebSocketStompClient::stop); }

    String rest(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder b, String who, String body) throws Exception {
        b.header("Authorization", "Bearer " + tok.get(who));
        if (body != null) b.contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(b).andReturn().getResponse().getContentAsString();
    }

    /** One connected browser: everything it receives lands in a queue. */
    class Conn extends StompSessionHandlerAdapter {
        StompSession session; final BlockingQueue<Map<String, Object>> topic = new LinkedBlockingQueue<>(), mine = new LinkedBlockingQueue<>();
        volatile boolean errored;
        @Override public Type getPayloadType(StompHeaders h) { return Map.class; }
        @SuppressWarnings("unchecked") @Override public void handleFrame(StompHeaders h, Object p) { (h.getDestination() != null && h.getDestination().startsWith("/topic") ? topic : mine).add((Map<String, Object>) p); }
        @Override public void handleTransportError(StompSession s, Throwable e) { errored = true; }
        @Override public void handleException(StompSession s, StompCommand c, StompHeaders h, byte[] p, Throwable e) { errored = true; }
        void watchRoom(String id) { session.subscribe("/user/queue/notifications", this); session.subscribe("/topic/rooms/" + id, this); }
        Map<String, Object> next(BlockingQueue<Map<String, Object>> q, String type) throws Exception { return next(q, type, null); }
        /** The next event of that type, optionally only one caused by the given user (you also receive your own entering). */
        Map<String, Object> next(BlockingQueue<Map<String, Object>> q, String type, String sender) throws Exception {
            long end = System.currentTimeMillis() + 5000;
            while (System.currentTimeMillis() < end) { Map<String, Object> m = q.poll(200, TimeUnit.MILLISECONDS); if (m != null && type.equals(m.get("type")) && (sender == null || sender.equals(m.get("senderId")))) return m; }
            fail("no " + type + " event arrived");
            return null;
        }
        boolean quiet(BlockingQueue<Map<String, Object>> q, String type, long ms) throws Exception { return quiet(q, type, ms, null); }
        boolean quiet(BlockingQueue<Map<String, Object>> q, String type, long ms, String sender) throws Exception {
            long end = System.currentTimeMillis() + ms;
            while (System.currentTimeMillis() < end) { Map<String, Object> m = q.poll(100, TimeUnit.MILLISECONDS); if (m != null && type.equals(m.get("type")) && (sender == null || sender.equals(m.get("senderId")))) return false; }
            return true;
        }
        boolean closes() throws Exception { for (int i = 0; i < 50; i++) { if (!session.isConnected() || errored) return true; Thread.sleep(100); } return false; }
        void move(String id, double x, double z) { session.send("/app/rooms/" + id + "/move", Map.of("x", x, "z", z, "heading", 0.5, "moving", true)); }
    }

    Conn connect(String token) throws Exception {
        WebSocketStompClient c = new WebSocketStompClient(new StandardWebSocketClient());
        MappingJackson2MessageConverter conv = new MappingJackson2MessageConverter(); conv.setObjectMapper(json); c.setMessageConverter(conv);
        clients.add(c);
        WebSocketHttpHeaders h = new WebSocketHttpHeaders(); h.setOrigin("http://localhost:5173");
        StompHeaders sh = new StompHeaders(); if (token != null) sh.add("Authorization", "Bearer " + token);
        Conn conn = new Conn();
        conn.session = c.connectAsync("ws://localhost:" + port + "/ws", h, sh, conn).get(5, TimeUnit.SECONDS);
        return conn;
    }
    Conn as(String n) throws Exception { return connect(tok.get(n)); }

    @Test void connectionNeedsAValidToken() {
        assertThrows(Exception.class, () -> connect(null));
        assertThrows(Exception.class, () -> connect("not-a-token"));
    }

    @Test void onlyMembersCanWatchARoom() throws Exception {
        Conn c = as("c");
        c.session.subscribe("/topic/rooms/" + room, c);
        assertTrue(c.closes(), "a non-member is cut off");
        Conn b = as("b");
        b.session.subscribe("/topic/rooms/" + UUID.randomUUID(), b);
        assertTrue(b.closes(), "an unknown room is refused");
        Conn b2 = as("b");
        b2.session.subscribe("/topic/other", b2);
        assertTrue(b2.closes(), "other destinations are refused");
    }

    @Test void playersSeeEachOtherEnterMoveAndLeave() throws Exception {
        Conn a = as("a"); a.watchRoom(room);
        Map<String, Object> st = a.next(a.mine, "room.state");
        assertEquals(1, ((List<?>) ((Map<?, ?>) st.get("payload")).get("players")).size());
        Conn b = as("b"); b.watchRoom(room);
        Map<String, Object> entered = a.next(a.topic, "player.entered", ids.get("b"));
        assertEquals(ids.get("b"), entered.get("senderId"));
        assertEquals("user_b", ((Map<?, ?>) ((Map<?, ?>) entered.get("payload")).get("person")).get("username"));
        assertEquals(2, ((List<?>) ((Map<?, ?>) b.next(b.mine, "room.state").get("payload")).get("players")).size());

        b.move(room, 2.5, -1.0);
        Map<String, Object> moved = a.next(a.topic, "player.position.updated");
        Map<?, ?> pl = (Map<?, ?>) moved.get("payload");
        assertEquals(2.5, ((Number) pl.get("x")).doubleValue(), 1e-9); assertEquals(-1.0, ((Number) pl.get("z")).doubleValue(), 1e-9);
        assertEquals(ids.get("b"), moved.get("senderId"));
        assertNotNull(moved.get("id")); assertNotNull(moved.get("timestamp"));

        b.session.send("/app/rooms/" + room + "/status", Map.of("status", "focus"));
        assertEquals("focus", ((Map<?, ?>) a.next(a.topic, "player.status.updated").get("payload")).get("status"));

        // a late joiner is told where b is standing
        Conn a2 = as("a"); a2.watchRoom(room);
        List<?> players = (List<?>) ((Map<?, ?>) a2.next(a2.mine, "room.state").get("payload")).get("players");
        assertEquals(2, players.size());
        Map<?, ?> bPos = players.stream().map(p -> (Map<?, ?>) p).filter(p -> "user_b".equals(((Map<?, ?>) p.get("person")).get("username"))).findFirst().orElseThrow();
        assertEquals(2.5, ((Number) bPos.get("x")).doubleValue(), 1e-9); assertEquals("focus", bPos.get("status"));

        b.session.disconnect();
        assertEquals(ids.get("b"), a.next(a.topic, "player.left", ids.get("b")).get("senderId"));
    }

    @Test void badMovesAreDroppedAndFloodsAreLimited() throws Exception {
        Conn a = as("a"); a.watchRoom(room); a.next(a.mine, "room.state");
        a.move(room, 99, 0);                                       // outside the room
        a.session.send("/app/rooms/" + room + "/move", Map.of("x", 1.0));   // incomplete
        a.session.send("/app/rooms/" + room + "/status", Map.of("status", "flying"));
        assertTrue(a.quiet(a.topic, "player.position.updated", 700), "invalid moves are not broadcast");
        assertTrue(a.quiet(a.topic, "player.status.updated", 200), "unknown statuses are not broadcast");
        for (int i = 0; i < 80; i++) a.move(room, (i % 10) / 10.0, 0);
        Thread.sleep(1200);
        int got = 0; while (a.topic.poll() != null) got++;
        assertTrue(got > 0 && got < 50, "flood limited, received " + got);
    }

    @Test void movingWithoutBeingInTheRoomIsRefused() throws Exception {
        Conn a = as("a");
        a.move(room, 1, 1);          // never subscribed, so not present
        assertTrue(a.closes());
    }

    @Test void leavingByRestRemovesYouFromTheLiveRoom() throws Exception {
        Conn a = as("a"); a.watchRoom(room); a.next(a.mine, "room.state");
        Conn b = as("b"); b.watchRoom(room); b.next(b.mine, "room.state"); a.next(a.topic, "player.entered", ids.get("b"));
        rest(post("/api/v1/rooms/" + room + "/leave"), "b", null);
        // the two announcements can arrive in either order, so collect both rather than waiting for one and dropping the other
        Set<String> seen = new HashSet<>();
        long end = System.currentTimeMillis() + 8000;
        while (seen.size() < 2 && System.currentTimeMillis() < end) {
            Map<String, Object> m = a.topic.poll(200, TimeUnit.MILLISECONDS);
            if (m != null && ids.get("b").equals(m.get("senderId")) && ("room.member.left".equals(m.get("type")) || "player.left".equals(m.get("type")))) seen.add((String) m.get("type"));
        }
        assertEquals(Set.of("room.member.left", "player.left"), seen);
        b.next(b.mine, "room.removed");
        b.move(room, 1, 1);
        assertTrue(b.closes(), "b can no longer act in the room");
        // and cannot come back without joining again
        Conn b2 = as("b");
        b2.session.subscribe("/topic/rooms/" + room, b2);
        assertTrue(b2.closes());
    }

    @Test void newMembersAreAnnounced() throws Exception {
        Conn a = as("a"); a.watchRoom(room); a.next(a.mine, "room.state");
        rest(post("/api/v1/rooms/" + room + "/join"), "c", null);
        Map<String, Object> e = a.next(a.topic, "room.member.joined");
        assertEquals("user_c", ((Map<?, ?>) ((Map<?, ?>) e.get("payload")).get("person")).get("username"));
    }

    @Test void anExpiredTokenStopsWorking() throws Exception {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder().issuer(com.studyhaven.security.JwtService.ISSUER).subject(ids.get("a")).issuedAt(now).expiresAt(now.plusSeconds(2)).build();
        String shortLived = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
        Conn a = connect(shortLived);
        a.watchRoom(room); a.next(a.mine, "room.state");
        Thread.sleep(2600);
        a.move(room, 1, 1);
        assertTrue(a.closes(), "after the token expires the connection is cut so the client reconnects with a fresh one");
    }

    @Test void twoTabsCountAsOnePlayer() throws Exception {
        Conn a = as("a"); a.watchRoom(room); a.next(a.mine, "room.state");
        Conn b1 = as("b"); b1.watchRoom(room); a.next(a.topic, "player.entered", ids.get("b"));
        Conn b2 = as("b"); b2.watchRoom(room); b2.next(b2.mine, "room.state");
        assertTrue(a.quiet(a.topic, "player.entered", 500, ids.get("b")), "a second tab is not announced again");
        b1.session.disconnect();
        assertTrue(a.quiet(a.topic, "player.left", 600, ids.get("b")), "still here through the other tab");
        b2.session.disconnect();
        a.next(a.topic, "player.left", ids.get("b"));
    }

    // ---- Phase 9d: cats ----
    void cat(Conn c, int variant, String name, double x, double z, String state) {
        c.session.send("/app/rooms/" + room + "/cat", Map.of("variantId", variant, "name", name, "x", x, "z", z, "heading", 0.3, "state", state));
    }
    void pet(Conn c, String ownerId) { c.session.send("/app/rooms/" + room + "/cat/pet", Map.of("ownerId", ownerId)); }

    @Test void everyoneSeesEveryMembersCatButNeverItsNeeds() throws Exception {
        Conn a = as("a"); a.watchRoom(room); a.next(a.mine, "room.state");
        cat(a, 7, "  Mochi ", 1.5, 1.0, "SLEEPING");
        Map<?, ?> p = (Map<?, ?>) a.next(a.topic, "cat.state.updated", ids.get("a")).get("payload");
        assertEquals(7, ((Number) p.get("variantId")).intValue()); assertEquals("Mochi", p.get("name")); assertEquals("SLEEPING", p.get("state"));
        assertFalse(p.containsKey("needs") || p.containsKey("hunger"));
        // someone arriving later is told about the cat in the room snapshot
        Conn b = as("b"); b.watchRoom(room);
        List<?> players = (List<?>) ((Map<?, ?>) b.next(b.mine, "room.state").get("payload")).get("players");
        Map<?, ?> ann = players.stream().map(o -> (Map<?, ?>) o).filter(m -> ids.get("a").equals(((Map<?, ?>) m.get("person")).get("id"))).findFirst().orElseThrow();
        assertEquals("Mochi", ((Map<?, ?>) ann.get("cat")).get("name"));
        // and the cat reaches a person already in the room when the owner enters afterwards
        Conn b2 = as("b"); cat(b, 12, "Pip", -2.0, 0.5, "IDLE");
        assertEquals("Pip", ((Map<?, ?>) a.next(a.topic, "cat.state.updated", ids.get("b")).get("payload")).get("name"));
    }

    @Test void badCatMessagesAreDropped() throws Exception {
        Conn a = as("a"); a.watchRoom(room); a.next(a.mine, "room.state");
        cat(a, 0, "x", 1, 1, "IDLE"); cat(a, 91, "x", 1, 1, "IDLE"); cat(a, 3, "   ", 1, 1, "IDLE");
        cat(a, 3, "x".repeat(41), 1, 1, "IDLE"); cat(a, 3, "ok", 1, 1, "FLYING"); cat(a, 3, "ok", 50, 1, "IDLE");
        assertTrue(a.quiet(a.topic, "cat.state.updated", 700, ids.get("a")));
        Conn outsider = as("c");      // not a member, so never present
        outsider.session.send("/app/rooms/" + room + "/cat", Map.of("variantId", 3, "name", "ok", "x", 1.0, "z", 1.0, "heading", 0.0, "state", "IDLE"));
        assertTrue(a.quiet(a.topic, "cat.state.updated", 500));
    }

    @Test void membersCanPetACatThatIsNearThem() throws Exception {
        Conn a = as("a"); a.watchRoom(room); a.next(a.mine, "room.state");
        Conn b = as("b"); b.watchRoom(room); b.next(b.mine, "room.state");
        cat(a, 5, "Mochi", 4.5, -3.5, "IDLE"); a.next(a.topic, "cat.state.updated", ids.get("a"));
        pet(b, ids.get("a"));                                 // b is at the start spot (0, 1.5): too far
        assertTrue(a.quiet(a.topic, "cat.interaction.started", 600));
        b.move(room, 4.0, -3.0); b.next(b.topic, "player.position.updated", ids.get("b"));
        pet(b, ids.get("a"));
        Map<String, Object> ev = a.next(a.topic, "cat.interaction.started");
        Map<?, ?> pl = (Map<?, ?>) ev.get("payload");
        assertEquals("pet", pl.get("kind")); assertEquals(ids.get("a"), pl.get("ownerId")); assertEquals(ids.get("b"), pl.get("byId")); assertEquals(ids.get("b"), ev.get("senderId"));
        pet(a, ids.get("a"));                                 // petting your own cat goes through the normal way, not the room
        assertTrue(a.quiet(a.topic, "cat.interaction.started", 500, ids.get("a")));
    }

    @Test void petsAreLimitedAndNeedACatInTheRoom() throws Exception {
        Conn a = as("a"); a.watchRoom(room); a.next(a.mine, "room.state");
        Conn b = as("b"); b.watchRoom(room); b.next(b.mine, "room.state");
        pet(b, ids.get("a"));                                 // a has not sent a cat yet
        assertTrue(a.quiet(a.topic, "cat.interaction.started", 500));
        cat(a, 5, "Mochi", 0.5, 1.5, "IDLE"); a.next(a.topic, "cat.state.updated", ids.get("a"));
        for (int i = 0; i < 10; i++) pet(b, ids.get("a"));
        int seen = 0; while (!a.quiet(a.topic, "cat.interaction.started", 600)) seen++;
        assertEquals(3, seen);
    }

    @Test void aCatLeavesWithItsOwner() throws Exception {
        Conn a = as("a"); a.watchRoom(room); a.next(a.mine, "room.state");
        cat(a, 5, "Mochi", 0.5, 1.5, "IDLE"); a.next(a.topic, "cat.state.updated", ids.get("a"));
        a.session.disconnect();
        Conn b = as("b"); b.watchRoom(room);
        List<?> players = (List<?>) ((Map<?, ?>) b.next(b.mine, "room.state").get("payload")).get("players");
        assertEquals(1, players.size());      // only b: a's cat is gone with a
    }
}
