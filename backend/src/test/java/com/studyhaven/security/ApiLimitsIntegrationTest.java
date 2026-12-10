package com.studyhaven.security;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** The general request limit and the request size cap, with small limits so they are quick to reach. */
@SpringBootTest(properties = { "app.rate-limit.user-per-minute=6", "app.rate-limit.address-per-minute=4", "app.max-request-bytes=2000" })
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ApiLimitsIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    String login(String n, String addr) throws Exception {
        String body = "{\"email\":\"" + n + "@x.com\",\"username\":\"lim_" + n + "\",\"password\":\"secret123\"}";
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(body).with(r -> { r.setRemoteAddr(addr); return r; })).andExpect(status().isCreated());
        jdbc.update("update users set email_verified = true where email = ?", n + "@x.com");
        String res = mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"" + n + "@x.com\",\"password\":\"secret123\"}").with(r -> { r.setRemoteAddr(addr); return r; })).andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readTree(res).get("accessToken").asText();
    }

    @Test void tooManyRequestsFromOneUserAreSlowedDownButOthersAreNotAffected() throws Exception {
        jdbc.update("delete from users where email in ('l1@x.com', 'l2@x.com')");
        String a = login("l1", "10.20.0.1"), b = login("l2", "10.20.0.2");
        for (int i = 0; i < 6; i++) mvc.perform(get("/api/v1/inventory").header("Authorization", a)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/inventory").header("Authorization", a)).andExpect(status().isTooManyRequests())
            .andExpect(header().exists("Retry-After")).andExpect(jsonPath("$.code").value("RATE_LIMITED"));
        mvc.perform(get("/api/v1/inventory").header("Authorization", b)).andExpect(status().isOk());      // another person is fine
    }

    @Test void callsWithoutALoginAreLimitedPerAddressAndHealthIsNeverCounted() throws Exception {
        for (int i = 0; i < 4; i++) mvc.perform(get("/api/v1/inventory").with(r -> { r.setRemoteAddr("10.30.0.9"); return r; })).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/inventory").with(r -> { r.setRemoteAddr("10.30.0.9"); return r; })).andExpect(status().isTooManyRequests());
        mvc.perform(get("/api/v1/inventory").with(r -> { r.setRemoteAddr("10.30.0.10"); return r; })).andExpect(status().isUnauthorized());   // a different address
        for (int i = 0; i < 10; i++) mvc.perform(get("/api/v1/health").with(r -> { r.setRemoteAddr("10.30.0.9"); return r; })).andExpect(status().isOk());
    }

    @Test void aRequestBodyOverTheLimitIsRefused() throws Exception {
        jdbc.update("delete from users where email = 'l3@x.com'");
        String t = login("l3", "10.40.0.1");
        String big = "{\"title\":\"" + "x".repeat(3000) + "\"}";
        mvc.perform(post("/api/v1/tasks").header("Authorization", t).contentType(MediaType.APPLICATION_JSON).content(big)).andExpect(status().isPayloadTooLarge()).andExpect(jsonPath("$.code").value("TOO_LARGE"));
        mvc.perform(post("/api/v1/tasks").header("Authorization", t).contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"small\"}")).andExpect(status().is2xxSuccessful());
    }
}
