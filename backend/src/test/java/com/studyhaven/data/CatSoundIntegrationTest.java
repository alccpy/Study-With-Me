package com.studyhaven.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
class CatSoundIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    String ta, tb;

    @BeforeEach void setUp() throws Exception {
        jdbc.update("delete from users");
        ta = login("a"); tb = login("b");
    }

    String login(String n) throws Exception {
        String body = "{\"email\":\"" + n + "@x.com\",\"username\":\"user_" + n + "\",\"password\":\"secret123\"}";
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(body).with(r -> { r.setRemoteAddr("10.1." + (int) (Math.random() * 250) + ".2"); return r; })).andExpect(status().isCreated());
        jdbc.update("update users set email_verified = true where email = ?", n + "@x.com");
        String res = mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"" + n + "@x.com\",\"password\":\"secret123\"}")).andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readTree(res).get("accessToken").asText();
    }
    ResultActions send(MockHttpServletRequestBuilder b, String token, String body) throws Exception {
        b.header("Authorization", token);
        if (body != null) b.contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(b);
    }

    static final String STATE = "{\"needs\":{\"hunger\":62.4,\"thirst\":70,\"energy\":88,\"happiness\":55,\"playfulness\":41.6},"
        + "\"position\":{\"x\":1.5,\"y\":0,\"z\":-2,\"heading\":0.7,\"perchId\":null,\"foodAmount\":80,\"waterAmount\":75},\"savedAt\":%d,\"currentState\":\"idle\"}";
    String state() { return String.format(STATE, System.currentTimeMillis() - 1000); }

    // ---- cat ----

    @Test void noCatUntilChosen() throws Exception {
        send(get("/api/v1/cats/me"), ta, null).andExpect(status().isNotFound());
    }

    @Test void chooseRenameAndLoad() throws Exception {
        String created = send(put("/api/v1/cats/me"), ta, "{\"variantId\":7}").andExpect(status().isOk())
            .andExpect(jsonPath("$.variantId").value(7)).andExpect(jsonPath("$.name").value("My cat")).andReturn().getResponse().getContentAsString();
        String id = json.readTree(created).get("id").asText();
        send(put("/api/v1/cats/me"), ta, "{\"variantId\":42,\"name\":\"  Miso \"}").andExpect(jsonPath("$.variantId").value(42)).andExpect(jsonPath("$.name").value("Miso")).andExpect(jsonPath("$.id").value(id));
        // omitting the name keeps it
        send(put("/api/v1/cats/me"), ta, "{\"variantId\":43}").andExpect(jsonPath("$.name").value("Miso"));
        assertEquals(1, jdbc.queryForObject("select count(*) from cats", Integer.class));
        send(get("/api/v1/cats/me"), ta, null).andExpect(jsonPath("$.variantId").value(43));
    }

    @Test void stateIsSavedAndLoaded() throws Exception {
        send(put("/api/v1/cats/me"), ta, "{\"variantId\":3,\"state\":" + state() + "}").andExpect(status().isOk())
            .andExpect(jsonPath("$.needs.hunger").value(62)).andExpect(jsonPath("$.needs.playfulness").value(42))
            .andExpect(jsonPath("$.position.x").value(1.5)).andExpect(jsonPath("$.position.foodAmount").value(80.0))
            .andExpect(jsonPath("$.currentState").value("idle")).andExpect(jsonPath("$.lastSimulatedAt").isNotEmpty());
        send(get("/api/v1/cats/me"), ta, null).andExpect(jsonPath("$.position.z").value(-2.0));
    }

    @Test void rejectsBadInput() throws Exception {
        send(put("/api/v1/cats/me"), ta, "{\"variantId\":91}").andExpect(status().isBadRequest());
        send(put("/api/v1/cats/me"), ta, "{\"variantId\":0}").andExpect(status().isBadRequest());
        send(put("/api/v1/cats/me"), ta, "{}").andExpect(status().isBadRequest());
        send(put("/api/v1/cats/me"), ta, "{\"variantId\":1,\"name\":\"   \"}").andExpect(status().isBadRequest());
        send(put("/api/v1/cats/me"), ta, "{\"variantId\":1,\"name\":\"" + "x".repeat(41) + "\"}").andExpect(status().isBadRequest());
        send(put("/api/v1/cats/me"), ta, "{\"variantId\":1,\"state\":" + state().replace("\"hunger\":62.4", "\"hunger\":140") + "}").andExpect(status().isBadRequest());
        send(put("/api/v1/cats/me"), ta, "{\"variantId\":1,\"state\":" + String.format(STATE, System.currentTimeMillis() + 3_600_000L) + "}").andExpect(status().isBadRequest());
        assertEquals(0, jdbc.queryForObject("select count(*) from cats", Integer.class));
    }

    @Test void catsArePrivate() throws Exception {
        String id = json.readTree(send(put("/api/v1/cats/me"), ta, "{\"variantId\":5,\"name\":\"Secret\"}").andReturn().getResponse().getContentAsString()).get("id").asText();
        send(get("/api/v1/cats/" + id), ta, null).andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Secret"));
        send(get("/api/v1/cats/" + id + "/status"), ta, null).andExpect(status().isOk()).andExpect(jsonPath("$.needs.hunger").value(80));
        send(get("/api/v1/cats/" + id), tb, null).andExpect(status().isNotFound());
        send(get("/api/v1/cats/" + id + "/status"), tb, null).andExpect(status().isNotFound());
        // b's own cat is separate and a's is untouched by b's saves
        send(put("/api/v1/cats/me"), tb, "{\"variantId\":9,\"name\":\"Other\"}").andExpect(status().isOk());
        send(get("/api/v1/cats/me"), ta, null).andExpect(jsonPath("$.name").value("Secret")).andExpect(jsonPath("$.variantId").value(5));
        mvc.perform(get("/api/v1/cats/me")).andExpect(status().isUnauthorized());
        mvc.perform(put("/api/v1/cats/me").contentType(MediaType.APPLICATION_JSON).content("{\"variantId\":1}")).andExpect(status().isUnauthorized());
    }

    // ---- sound presets ----

    static String preset(String name) {
        return "{\"name\":\"" + name + "\",\"items\":[{\"soundType\":\"rain\",\"volume\":0.5,\"enabled\":true,\"intensity\":3},{\"soundType\":\"fireplace\",\"volume\":0.8,\"enabled\":false,\"intensity\":0}]}";
    }

    @Test void presetLifecycle() throws Exception {
        String res = send(post("/api/v1/sound-presets"), ta, preset("  Rainy night ")).andExpect(status().isCreated())
            .andExpect(jsonPath("$.name").value("Rainy night")).andExpect(jsonPath("$.items.length()").value(2)).andReturn().getResponse().getContentAsString();
        String id = json.readTree(res).get("id").asText();
        send(get("/api/v1/sound-presets"), ta, null).andExpect(jsonPath("$.length()").value(1)).andExpect(jsonPath("$[0].id").value(id))
            .andExpect(jsonPath("$[0].items[?(@.soundType=='rain')].intensity").value(3)).andExpect(jsonPath("$[0].items[?(@.soundType=='fireplace')].volume").value(0.8));
        send(delete("/api/v1/sound-presets/" + id), ta, null).andExpect(status().isNoContent());
        send(get("/api/v1/sound-presets"), ta, null).andExpect(jsonPath("$.length()").value(0));
        assertEquals(0, jdbc.queryForObject("select count(*) from sound_preset_items", Integer.class));
        send(delete("/api/v1/sound-presets/" + id), ta, null).andExpect(status().isNotFound());
    }

    @Test void presetNamesAreUniquePerUserIgnoringCase() throws Exception {
        send(post("/api/v1/sound-presets"), ta, preset("Focus")).andExpect(status().isCreated());
        send(post("/api/v1/sound-presets"), ta, preset("FOCUS")).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("NAME_TAKEN"));
        send(post("/api/v1/sound-presets"), tb, preset("Focus")).andExpect(status().isCreated());   // another user may reuse it
    }

    @Test void presetIdempotencyAndOwnership() throws Exception {
        String id = java.util.UUID.randomUUID().toString();
        String body = preset("Mine").replace("{\"name\"", "{\"id\":\"" + id + "\",\"name\"");
        send(post("/api/v1/sound-presets"), ta, body).andExpect(status().isCreated());
        send(post("/api/v1/sound-presets"), ta, body).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(id));
        assertEquals(1, jdbc.queryForObject("select count(*) from sound_presets", Integer.class));
        send(post("/api/v1/sound-presets"), tb, body.replace("Mine", "Theirs")).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ID_TAKEN"));
        // b can neither see nor delete a's preset
        send(get("/api/v1/sound-presets"), tb, null).andExpect(jsonPath("$.length()").value(0));
        send(delete("/api/v1/sound-presets/" + id), tb, null).andExpect(status().isNotFound());
        send(get("/api/v1/sound-presets"), ta, null).andExpect(jsonPath("$.length()").value(1));
        mvc.perform(get("/api/v1/sound-presets")).andExpect(status().isUnauthorized());
    }

    @Test void presetValidation() throws Exception {
        send(post("/api/v1/sound-presets"), ta, "{\"name\":\"\",\"items\":[{\"soundType\":\"rain\",\"volume\":0.5,\"enabled\":true,\"intensity\":1}]}").andExpect(status().isBadRequest());
        send(post("/api/v1/sound-presets"), ta, "{\"name\":\"   \",\"items\":[{\"soundType\":\"rain\",\"volume\":0.5,\"enabled\":true,\"intensity\":1}]}").andExpect(status().isBadRequest());
        send(post("/api/v1/sound-presets"), ta, preset("x".repeat(41))).andExpect(status().isBadRequest());
        send(post("/api/v1/sound-presets"), ta, "{\"name\":\"A\",\"items\":[]}").andExpect(status().isBadRequest());
        send(post("/api/v1/sound-presets"), ta, "{\"name\":\"A\",\"items\":[{\"soundType\":\"drums\",\"volume\":0.5,\"enabled\":true,\"intensity\":1}]}").andExpect(status().isBadRequest());
        send(post("/api/v1/sound-presets"), ta, "{\"name\":\"A\",\"items\":[{\"soundType\":\"rain\",\"volume\":1.5,\"enabled\":true,\"intensity\":1}]}").andExpect(status().isBadRequest());
        send(post("/api/v1/sound-presets"), ta, "{\"name\":\"A\",\"items\":[{\"soundType\":\"rain\",\"volume\":0.5,\"enabled\":true,\"intensity\":9}]}").andExpect(status().isBadRequest());
        send(post("/api/v1/sound-presets"), ta, "{\"name\":\"A\",\"items\":[{\"soundType\":\"rain\",\"volume\":0.5,\"enabled\":true,\"intensity\":1},{\"soundType\":\"rain\",\"volume\":0.5,\"enabled\":true,\"intensity\":1}]}").andExpect(status().isBadRequest());
        assertEquals(0, jdbc.queryForObject("select count(*) from sound_presets", Integer.class));
    }

    @Test void presetLimit() throws Exception {
        for (int i = 0; i < 20; i++) send(post("/api/v1/sound-presets"), ta, preset("P" + i)).andExpect(status().isCreated());
        send(post("/api/v1/sound-presets"), ta, preset("P20")).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("LIMIT_REACHED"));
    }

    @Test void browserPreflightAllowsEveryMethodTheAppUses() throws Exception {
        // the front end (another origin in production) saves the cat with PUT, so the preflight must allow it
        for (String m : new String[] {"PUT", "POST", "PATCH", "DELETE"})
            mvc.perform(options("/api/v1/cats/me").header("Origin", "http://localhost:5173").header("Access-Control-Request-Method", m).header("Access-Control-Request-Headers", "authorization,content-type"))
                .andExpect(status().isOk());
        mvc.perform(options("/api/v1/cats/me").header("Origin", "https://evil.example").header("Access-Control-Request-Method", "PUT")).andExpect(status().isForbidden());
    }
}
