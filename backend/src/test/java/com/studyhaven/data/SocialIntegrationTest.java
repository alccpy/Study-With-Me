package com.studyhaven.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import java.util.concurrent.*;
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
class SocialIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    final Map<String, String> tok = new HashMap<>(), ids = new HashMap<>();

    @BeforeEach void setUp() throws Exception {
        jdbc.update("delete from users");
        tok.clear(); ids.clear();
        for (String n : new String[] {"a", "b", "c"}) user(n);
    }

    void user(String n) throws Exception {
        String body = "{\"email\":\"" + n + "@x.com\",\"username\":\"user_" + n + "\",\"password\":\"secret123\"}";
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(body).with(r -> { r.setRemoteAddr("10.2." + (int) (Math.random() * 250) + "." + (int) (Math.random() * 250)); return r; })).andExpect(status().isCreated());
        jdbc.update("update users set email_verified = true where email = ?", n + "@x.com");
        JsonNode res = json.readTree(mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"" + n + "@x.com\",\"password\":\"secret123\"}")).andReturn().getResponse().getContentAsString());
        tok.put(n, "Bearer " + res.get("accessToken").asText()); ids.put(n, res.at("/user/id").asText());
    }
    ResultActions s(MockHttpServletRequestBuilder b, String who, String body) throws Exception {
        b.header("Authorization", tok.get(who));
        if (body != null) b.contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(b);
    }
    JsonNode j(ResultActions r) throws Exception { return json.readTree(r.andReturn().getResponse().getContentAsString()); }

    void befriend(String x, String y) throws Exception {
        s(post("/api/v1/friends/requests"), x, "{\"username\":\"user_" + y + "\"}").andExpect(status().isCreated());
        String rid = j(s(get("/api/v1/friends"), y, null)).at("/incoming/0/requestId").asText();
        s(patch("/api/v1/friends/requests/" + rid), y, "{\"action\":\"accept\"}").andExpect(status().isNoContent());
    }
    String room(String who, String type, int max) throws Exception {
        return j(s(post("/api/v1/rooms"), who, "{\"name\":\"Study group\",\"type\":\"" + type + "\",\"maximumMembers\":" + max + "}").andExpect(status().isCreated())).get("id").asText();
    }

    // ---- friends ----

    @Test void friendRequestFlow() throws Exception {
        s(post("/api/v1/friends/requests"), "a", "{\"username\":\"USER_B\"}").andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("pending")).andExpect(jsonPath("$.person.username").value("user_b"));
        s(get("/api/v1/friends"), "a", null).andExpect(jsonPath("$.outgoing.length()").value(1)).andExpect(jsonPath("$.friends.length()").value(0));
        s(get("/api/v1/friends"), "b", null).andExpect(jsonPath("$.incoming.length()").value(1)).andExpect(jsonPath("$.incoming[0].person.username").value("user_a"));
        s(post("/api/v1/friends/requests"), "a", "{\"username\":\"user_b\"}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("REQUEST_EXISTS"));
        String rid = j(s(get("/api/v1/friends"), "b", null)).at("/incoming/0/requestId").asText();
        s(patch("/api/v1/friends/requests/" + rid), "a", "{\"action\":\"accept\"}").andExpect(status().isNotFound());   // the sender cannot accept their own request
        s(patch("/api/v1/friends/requests/" + rid), "c", "{\"action\":\"accept\"}").andExpect(status().isNotFound());
        s(patch("/api/v1/friends/requests/" + rid), "b", "{\"action\":\"accept\"}").andExpect(status().isNoContent());
        s(get("/api/v1/friends"), "a", null).andExpect(jsonPath("$.friends[0].person.username").value("user_b")).andExpect(jsonPath("$.outgoing.length()").value(0));
        s(get("/api/v1/friends"), "b", null).andExpect(jsonPath("$.friends[0].person.username").value("user_a"));
        s(post("/api/v1/friends/requests"), "b", "{\"username\":\"user_a\"}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ALREADY_FRIENDS"));
        s(get("/api/v1/friends"), "c", null).andExpect(jsonPath("$.friends.length()").value(0));
        s(delete("/api/v1/friends/" + ids.get("a")), "b", null).andExpect(status().isNoContent());
        s(get("/api/v1/friends"), "a", null).andExpect(jsonPath("$.friends.length()").value(0));
        s(delete("/api/v1/friends/" + ids.get("a")), "b", null).andExpect(status().isNotFound());
    }

    @Test void requestEdgeCases() throws Exception {
        s(post("/api/v1/friends/requests"), "a", "{\"username\":\"user_a\"}").andExpect(status().isBadRequest());
        s(post("/api/v1/friends/requests"), "a", "{\"username\":\"nobody_here\"}").andExpect(status().isNotFound());
        s(post("/api/v1/friends/requests"), "a", "{\"username\":\"\"}").andExpect(status().isBadRequest());
        // declining removes the request; the sender may ask again
        s(post("/api/v1/friends/requests"), "a", "{\"username\":\"user_b\"}").andExpect(status().isCreated());
        String rid = j(s(get("/api/v1/friends"), "b", null)).at("/incoming/0/requestId").asText();
        s(patch("/api/v1/friends/requests/" + rid), "b", "{\"action\":\"decline\"}").andExpect(status().isNoContent());
        s(get("/api/v1/friends"), "a", null).andExpect(jsonPath("$.outgoing.length()").value(0));
        s(post("/api/v1/friends/requests"), "a", "{\"username\":\"user_b\"}").andExpect(status().isCreated());
        // the sender can cancel
        s(delete("/api/v1/friends/" + ids.get("b")), "a", null).andExpect(status().isNoContent());
        s(get("/api/v1/friends"), "b", null).andExpect(jsonPath("$.incoming.length()").value(0));
        // bad action
        s(patch("/api/v1/friends/requests/" + UUID.randomUUID()), "b", "{\"action\":\"block\"}").andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/friends")).andExpect(status().isUnauthorized());
    }

    @Test void requestsThatCrossBecomeFriends() throws Exception {
        s(post("/api/v1/friends/requests"), "a", "{\"username\":\"user_b\"}").andExpect(status().isCreated());
        s(post("/api/v1/friends/requests"), "b", "{\"username\":\"user_a\"}").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("accepted"));
        s(get("/api/v1/friends"), "a", null).andExpect(jsonPath("$.friends.length()").value(1));
        assertEquals(1, jdbc.queryForObject("select count(*) from friendships", Integer.class));
    }

    @Test void friendRequestsAreRateLimited() throws Exception {
        for (int i = 0; i < 20; i++) s(post("/api/v1/friends/requests"), "a", "{\"username\":\"nobody" + i + "\"}").andExpect(status().isNotFound());
        s(post("/api/v1/friends/requests"), "a", "{\"username\":\"user_b\"}").andExpect(status().isTooManyRequests());
    }

    // ---- rooms ----

    @Test void publicRoomLifecycle() throws Exception {
        JsonNode created = j(s(post("/api/v1/rooms"), "a", "{\"name\":\"  Late night  \",\"type\":\"public\"}").andExpect(status().isCreated()).andExpect(jsonPath("$.name").value("Late night"))
            .andExpect(jsonPath("$.maximumMembers").value(8)).andExpect(jsonPath("$.host").value(true)).andExpect(jsonPath("$.code").isNotEmpty()).andExpect(jsonPath("$.members.length()").value(1)));
        String id = created.get("id").asText();
        assertEquals(8, created.get("code").asText().length());
        // another user sees the public room, without its code or member list
        s(get("/api/v1/rooms"), "b", null).andExpect(jsonPath("$.length()").value(1)).andExpect(jsonPath("$[0].member").value(false)).andExpect(jsonPath("$[0].code").isEmpty()).andExpect(jsonPath("$[0].members").isEmpty());
        s(get("/api/v1/rooms/" + id), "b", null).andExpect(status().isOk()).andExpect(jsonPath("$.memberCount").value(1)).andExpect(jsonPath("$.code").isEmpty());
        s(post("/api/v1/rooms/" + id + "/join"), "b", null).andExpect(status().isOk()).andExpect(jsonPath("$.member").value(true)).andExpect(jsonPath("$.host").value(false)).andExpect(jsonPath("$.members.length()").value(2)).andExpect(jsonPath("$.code").isNotEmpty());
        s(post("/api/v1/rooms/" + id + "/join"), "b", null).andExpect(status().isOk());   // joining again changes nothing
        assertEquals(2, jdbc.queryForObject("select count(*) from room_members", Integer.class));
        s(post("/api/v1/rooms/" + id + "/leave"), "b", null).andExpect(status().isNoContent());
        s(post("/api/v1/rooms/" + id + "/leave"), "b", null).andExpect(status().isNotFound());
    }

    @Test void privateRoomsNeedACodeOrInvitation() throws Exception {
        String id = room("a", "private", 4);
        String code = j(s(get("/api/v1/rooms/" + id), "a", null)).get("code").asText();
        s(get("/api/v1/rooms"), "b", null).andExpect(jsonPath("$.length()").value(0));
        s(get("/api/v1/rooms"), "a", null).andExpect(jsonPath("$.length()").value(1));
        s(get("/api/v1/rooms/" + id), "b", null).andExpect(status().isNotFound());
        s(post("/api/v1/rooms/" + id + "/join"), "b", null).andExpect(status().isNotFound());
        s(post("/api/v1/rooms/" + id + "/join"), "b", "{\"code\":\"WRONG123\"}").andExpect(status().isNotFound());
        s(post("/api/v1/rooms/join-by-code"), "b", "{\"code\":\"ZZZZZZZZ\"}").andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("INVALID_CODE"));
        s(post("/api/v1/rooms/join-by-code"), "b", "{\"code\":\"" + code.toLowerCase() + "\"}").andExpect(status().isOk()).andExpect(jsonPath("$.member").value(true));
        s(post("/api/v1/rooms/" + id + "/join"), "c", "{\"code\":\"" + code + "\"}").andExpect(status().isOk());
        s(get("/api/v1/rooms/" + id), "c", null).andExpect(jsonPath("$.memberCount").value(3));
    }

    @Test void capacityIsEnforced() throws Exception {
        String id = room("a", "public", 2);
        s(post("/api/v1/rooms/" + id + "/join"), "b", null).andExpect(status().isOk());
        s(post("/api/v1/rooms/" + id + "/join"), "c", null).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ROOM_FULL"));
        s(post("/api/v1/rooms"), "a", "{\"name\":\"x\",\"type\":\"public\",\"maximumMembers\":9}").andExpect(status().isBadRequest());
        s(post("/api/v1/rooms"), "a", "{\"name\":\"x\",\"type\":\"public\",\"maximumMembers\":1}").andExpect(status().isBadRequest());
        s(post("/api/v1/rooms"), "a", "{\"name\":\"  \",\"type\":\"public\"}").andExpect(status().isBadRequest());
        s(post("/api/v1/rooms"), "a", "{\"name\":\"x\",\"type\":\"secret\"}").andExpect(status().isBadRequest());
        s(post("/api/v1/rooms"), "a", "{\"name\":\"" + "x".repeat(41) + "\",\"type\":\"public\"}").andExpect(status().isBadRequest());
    }

    @Test void lastSeatGoesToOnlyOneOfManyAtOnce() throws Exception {
        String id = room("a", "public", 3);   // host + 2 seats
        List<String> extra = new ArrayList<>();
        for (int i = 0; i < 6; i++) { String n = "x" + i; user(n); extra.add(n); }
        ExecutorService pool = Executors.newFixedThreadPool(6);
        List<Future<Integer>> fs = new ArrayList<>();
        for (String n : extra) fs.add(pool.submit(() -> s(post("/api/v1/rooms/" + id + "/join"), n, null).andReturn().getResponse().getStatus()));
        int ok = 0; for (Future<Integer> f : fs) if (f.get() == 200) ok++;
        pool.shutdown();
        assertEquals(2, ok);
        assertEquals(3, jdbc.queryForObject("select count(*) from room_members", Integer.class));
    }

    @Test void hostPassesToLongestMemberAndLastOneOutClosesTheRoom() throws Exception {
        String id = room("a", "public", 5);
        s(post("/api/v1/rooms/" + id + "/join"), "b", null).andExpect(status().isOk());
        Thread.sleep(20);
        s(post("/api/v1/rooms/" + id + "/join"), "c", null).andExpect(status().isOk());
        s(post("/api/v1/rooms/" + id + "/leave"), "a", null).andExpect(status().isNoContent());
        s(get("/api/v1/rooms/" + id), "b", null).andExpect(jsonPath("$.host").value(true)).andExpect(jsonPath("$.memberCount").value(2));
        s(get("/api/v1/rooms/" + id), "c", null).andExpect(jsonPath("$.host").value(false));
        assertEquals(ids.get("b"), jdbc.queryForObject("select owner_id::text from study_rooms", String.class));
        s(post("/api/v1/rooms/" + id + "/leave"), "b", null).andExpect(status().isNoContent());
        s(post("/api/v1/rooms/" + id + "/leave"), "c", null).andExpect(status().isNoContent());
        s(get("/api/v1/rooms/" + id), "c", null).andExpect(status().isNotFound());
        s(get("/api/v1/rooms"), "c", null).andExpect(jsonPath("$.length()").value(0));
        s(post("/api/v1/rooms/" + id + "/join"), "b", null).andExpect(status().isNotFound());
    }

    @Test void aUserCanBeInAtMostFiveRooms() throws Exception {
        for (int i = 0; i < 5; i++) room("a", "public", 4);
        s(post("/api/v1/rooms"), "a", "{\"name\":\"six\",\"type\":\"public\"}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("LIMIT_REACHED"));
        String other = room("b", "public", 4);
        s(post("/api/v1/rooms/" + other + "/join"), "a", null).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("LIMIT_REACHED"));
    }

    // ---- invitations ----

    @Test void invitationFlow() throws Exception {
        String id = room("a", "private", 4);
        s(post("/api/v1/rooms/" + id + "/invitations"), "a", "{\"username\":\"user_b\"}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("NOT_FRIENDS"));
        befriend("a", "b");
        s(post("/api/v1/rooms/" + id + "/invitations"), "b", "{\"username\":\"user_a\"}").andExpect(status().isNotFound());   // b is not in the room
        s(post("/api/v1/rooms/" + id + "/invitations"), "a", "{\"username\":\"nobody_here\"}").andExpect(status().isNotFound());
        s(post("/api/v1/rooms/" + id + "/invitations"), "a", "{\"username\":\"user_b\"}").andExpect(status().isCreated()).andExpect(jsonPath("$.roomName").value("Study group")).andExpect(jsonPath("$.from.username").value("user_a"));
        s(post("/api/v1/rooms/" + id + "/invitations"), "a", "{\"username\":\"user_b\"}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("INVITE_EXISTS"));
        s(get("/api/v1/invitations"), "c", null).andExpect(jsonPath("$.length()").value(0));
        String inv = j(s(get("/api/v1/invitations"), "b", null).andExpect(jsonPath("$.length()").value(1))).at("/0/id").asText();
        s(patch("/api/v1/invitations/" + inv), "c", "{\"action\":\"accept\"}").andExpect(status().isNotFound());
        s(patch("/api/v1/invitations/" + inv), "b", "{\"action\":\"accept\"}").andExpect(status().isOk()).andExpect(jsonPath("$.member").value(true)).andExpect(jsonPath("$.memberCount").value(2));
        s(get("/api/v1/invitations"), "b", null).andExpect(jsonPath("$.length()").value(0));
        s(post("/api/v1/rooms/" + id + "/invitations"), "a", "{\"username\":\"user_b\"}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ALREADY_MEMBER"));
    }

    @Test void invitationLetsYouIntoAPrivateRoomAndCanBeDeclined() throws Exception {
        String id = room("a", "private", 4);
        befriend("a", "b"); befriend("a", "c");
        s(post("/api/v1/rooms/" + id + "/invitations"), "a", "{\"username\":\"user_b\"}").andExpect(status().isCreated());
        s(post("/api/v1/rooms/" + id + "/invitations"), "a", "{\"username\":\"user_c\"}").andExpect(status().isCreated());
        s(post("/api/v1/rooms/" + id + "/join"), "b", null).andExpect(status().isOk());   // the invitation is the permission
        String invC = j(s(get("/api/v1/invitations"), "c", null)).at("/0/id").asText();
        s(patch("/api/v1/invitations/" + invC), "c", "{\"action\":\"decline\"}").andExpect(status().isNoContent());
        s(post("/api/v1/rooms/" + id + "/join"), "c", null).andExpect(status().isNotFound());
        s(patch("/api/v1/invitations/" + invC), "c", "{\"action\":\"accept\"}").andExpect(status().isNotFound());   // already answered
    }

    @Test void invitationCodeWorksOnlyForTheInvitee() throws Exception {
        String id = room("a", "private", 4);
        befriend("a", "b");
        s(post("/api/v1/rooms/" + id + "/invitations"), "a", "{\"username\":\"user_b\"}").andExpect(status().isCreated());
        String code = jdbc.queryForObject("select invitation_code from room_invitations", String.class);
        s(post("/api/v1/rooms/join-by-code"), "c", "{\"code\":\"" + code + "\"}").andExpect(status().isNotFound());
        s(post("/api/v1/rooms/join-by-code"), "b", "{\"code\":\"" + code + "\"}").andExpect(status().isOk()).andExpect(jsonPath("$.member").value(true));
        assertEquals("accepted", jdbc.queryForObject("select status from room_invitations", String.class));
    }

    @Test void expiredInvitationsAreUseless() throws Exception {
        String id = room("a", "private", 4);
        befriend("a", "b");
        s(post("/api/v1/rooms/" + id + "/invitations"), "a", "{\"username\":\"user_b\"}").andExpect(status().isCreated());
        String inv = j(s(get("/api/v1/invitations"), "b", null)).at("/0/id").asText();
        jdbc.update("update room_invitations set expires_at = now() - interval '1 minute'");
        s(get("/api/v1/invitations"), "b", null).andExpect(jsonPath("$.length()").value(0));
        s(patch("/api/v1/invitations/" + inv), "b", "{\"action\":\"accept\"}").andExpect(status().isNotFound());
        s(post("/api/v1/rooms/" + id + "/join"), "b", null).andExpect(status().isNotFound());
        // a new invitation replaces the expired one
        s(post("/api/v1/rooms/" + id + "/invitations"), "a", "{\"username\":\"user_b\"}").andExpect(status().isCreated());
    }

    @Test void acceptingAnInvitationToAFullRoomKeepsItPending() throws Exception {
        String id = room("a", "private", 2);
        befriend("a", "b"); befriend("a", "c");
        s(post("/api/v1/rooms/" + id + "/invitations"), "a", "{\"username\":\"user_b\"}").andExpect(status().isCreated());
        s(post("/api/v1/rooms/" + id + "/invitations"), "a", "{\"username\":\"user_c\"}").andExpect(status().isCreated());
        String invB = j(s(get("/api/v1/invitations"), "b", null)).at("/0/id").asText();
        String invC = j(s(get("/api/v1/invitations"), "c", null)).at("/0/id").asText();
        s(patch("/api/v1/invitations/" + invB), "b", "{\"action\":\"accept\"}").andExpect(status().isOk());
        s(patch("/api/v1/invitations/" + invC), "c", "{\"action\":\"accept\"}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ROOM_FULL"));
        s(get("/api/v1/invitations"), "c", null).andExpect(jsonPath("$.length()").value(1));
    }

    @Test void deletingTheAccountOwnerLeavesNoOrphans() throws Exception {
        String id = room("a", "public", 4);
        befriend("a", "b");
        jdbc.update("delete from users where email = 'a@x.com'");
        assertEquals(0, jdbc.queryForObject("select count(*) from study_rooms", Integer.class));
        assertEquals(0, jdbc.queryForObject("select count(*) from friendships", Integer.class));
        s(get("/api/v1/rooms/" + id), "b", null).andExpect(status().isNotFound());
    }
}
