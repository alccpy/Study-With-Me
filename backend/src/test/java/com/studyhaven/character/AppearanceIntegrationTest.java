package com.studyhaven.character;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.studyhaven.realtime.PresenceService;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AppearanceIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired PresenceService presence;

    record Who(String token, UUID id) {}

    Who signUp(String n) throws Exception {
        jdbc.update("delete from users where email = ?", n + "@x.com");
        String ip = "10.77." + (int) (Math.random() * 250) + ".1";
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"" + n + "@x.com\",\"username\":\"lk_" + n + "\",\"password\":\"secret123\"}").with(r -> { r.setRemoteAddr(ip); return r; })).andExpect(status().isCreated());
        String res = mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"" + n + "@x.com\",\"password\":\"secret123\"}").with(r -> { r.setRemoteAddr(ip); return r; })).andReturn().getResponse().getContentAsString();
        var tree = json.readTree(res);
        return new Who("Bearer " + tree.get("accessToken").asText(), UUID.fromString(tree.at("/user/id").asText()));
    }

    static final String LOOK = "{\"body\":0,\"skin\":3,\"hairStyle\":4,\"hairColor\":2,\"topStyle\":1,\"topColor\":5,\"bottomStyle\":2,\"bottomColor\":7,\"shoeStyle\":1,\"shoeColor\":3,\"hatStyle\":6,\"hatColor\":4}";

    @Test void aNewAccountHasNoLookUntilItChoosesOne() throws Exception {
        Who a = signUp("lk1" + UUID.randomUUID().toString().substring(0, 6));
        mvc.perform(get("/api/v1/users/me/appearance").header("Authorization", a.token)).andExpect(status().isOk()).andExpect(jsonPath("$.look").doesNotExist());
        mvc.perform(put("/api/v1/users/me/appearance").header("Authorization", a.token).contentType(MediaType.APPLICATION_JSON).content(LOOK)).andExpect(status().isOk()).andExpect(jsonPath("$.look.hairStyle").value(4));
        mvc.perform(get("/api/v1/users/me/appearance").header("Authorization", a.token)).andExpect(jsonPath("$.look.hatStyle").value(6)).andExpect(jsonPath("$.look.skin").value(3));
    }

    @Test void changingTheLookReplacesTheOldOne() throws Exception {
        Who a = signUp("lk2" + UUID.randomUUID().toString().substring(0, 6));
        mvc.perform(put("/api/v1/users/me/appearance").header("Authorization", a.token).contentType(MediaType.APPLICATION_JSON).content(LOOK)).andExpect(status().isOk());
        mvc.perform(put("/api/v1/users/me/appearance").header("Authorization", a.token).contentType(MediaType.APPLICATION_JSON).content(LOOK.replace("\"body\":0", "\"body\":1").replace("\"hatStyle\":6", "\"hatStyle\":0"))).andExpect(status().isOk());
        mvc.perform(get("/api/v1/users/me/appearance").header("Authorization", a.token)).andExpect(jsonPath("$.look.body").value(1)).andExpect(jsonPath("$.look.hatStyle").value(0));
    }

    @Test void everyFieldIsRangeChecked() throws Exception {
        Who a = signUp("lk3" + UUID.randomUUID().toString().substring(0, 6));
        String[][] bad = { {"\"body\":0", "\"body\":2"}, {"\"skin\":3", "\"skin\":8"}, {"\"hairStyle\":4", "\"hairStyle\":-1"}, {"\"hairColor\":2", "\"hairColor\":10"}, {"\"topStyle\":1", "\"topStyle\":5"}, {"\"topColor\":5", "\"topColor\":12"},
            {"\"bottomStyle\":2", "\"bottomStyle\":4"}, {"\"bottomColor\":7", "\"bottomColor\":99"}, {"\"shoeStyle\":1", "\"shoeStyle\":3"}, {"\"shoeColor\":3", "\"shoeColor\":10"}, {"\"hatStyle\":6", "\"hatStyle\":9"}, {"\"hatColor\":4", "\"hatColor\":10"} };
        for (String[] b : bad) mvc.perform(put("/api/v1/users/me/appearance").header("Authorization", a.token).contentType(MediaType.APPLICATION_JSON).content(LOOK.replace(b[0], b[1]))).andExpect(status().isBadRequest());
        mvc.perform(put("/api/v1/users/me/appearance").header("Authorization", a.token).contentType(MediaType.APPLICATION_JSON).content("{\"body\":0}")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/users/me/appearance").header("Authorization", a.token)).andExpect(jsonPath("$.look").doesNotExist());   // nothing bad was saved
    }

    @Test void theLookNeedsALoginAndIsPrivateToTheAccount() throws Exception {
        mvc.perform(get("/api/v1/users/me/appearance")).andExpect(status().isUnauthorized());
        mvc.perform(put("/api/v1/users/me/appearance").contentType(MediaType.APPLICATION_JSON).content(LOOK)).andExpect(status().isUnauthorized());
        Who a = signUp("lk4" + UUID.randomUUID().toString().substring(0, 6)), b = signUp("lk5" + UUID.randomUUID().toString().substring(0, 6));
        mvc.perform(put("/api/v1/users/me/appearance").header("Authorization", a.token).contentType(MediaType.APPLICATION_JSON).content(LOOK)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/users/me/appearance").header("Authorization", b.token)).andExpect(jsonPath("$.look").doesNotExist());
    }

    @Test void peopleInARoomAreShownWithTheirLookAndChangesReachTheRoom() throws Exception {
        Who a = signUp("lk6" + UUID.randomUUID().toString().substring(0, 6));
        mvc.perform(put("/api/v1/users/me/appearance").header("Authorization", a.token).contentType(MediaType.APPLICATION_JSON).content(LOOK)).andExpect(status().isOk());
        UUID room = UUID.randomUUID();
        presence.enter(room, a.id, "s/1");
        assertEquals(4, ((Look) PresenceService.describe(presence.get(room, a.id)).get("look")).hairStyle().intValue());
        mvc.perform(put("/api/v1/users/me/appearance").header("Authorization", a.token).contentType(MediaType.APPLICATION_JSON).content(LOOK.replace("\"hairStyle\":4", "\"hairStyle\":1"))).andExpect(status().isOk());
        assertEquals(1, ((Look) PresenceService.describe(presence.get(room, a.id)).get("look")).hairStyle().intValue());
        presence.leave(room, a.id, "s/1");
    }
}
