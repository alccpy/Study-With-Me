package com.studyhaven.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.studyhaven.mail.EmailSender;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthIntegrationTest {

    static class Outbox implements EmailSender {
        final List<String[]> sent = new ArrayList<>();
        public void sendPasswordReset(String to, String link) { sent.add(new String[] {"reset", to, link}); }
        String lastToken() { String l = sent.get(sent.size() - 1)[2]; return l.substring(l.indexOf("token=") + 6); }
    }

    @TestConfiguration
    static class Cfg { @Bean @Primary Outbox outbox() { return new Outbox(); } }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired Outbox outbox;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach void clean() {
        jdbc.update("delete from users");   // cascades to profiles, settings, tokens
        outbox.sent.clear();
    }

    static String uniq() { return UUID.randomUUID().toString().substring(0, 8); }

    MockHttpServletRequestBuilder jsonPost(String url, String body) {
        return post(url).contentType(MediaType.APPLICATION_JSON).content(body).with(r -> { r.setRemoteAddr("10." + (int) (Math.random() * 250) + ".1.1"); return r; });
    }

    MvcResult register(String email, String username, String password) throws Exception {
        return mvc.perform(jsonPost("/api/v1/auth/register", "{\"email\":\"" + email + "\",\"username\":\"" + username + "\",\"password\":\"" + password + "\"}")).andReturn();
    }

    /** Registers, then logs in. Returns the login response (access token + refresh cookie). */
    MvcResult signUp(String email, String username, String password) throws Exception {
        MvcResult r = register(email, username, password);
        assertEquals(201, r.getResponse().getStatus());
        return mvc.perform(jsonPost("/api/v1/auth/login", "{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}")).andExpect(status().isOk()).andReturn();
    }

    JsonNode body(MvcResult r) throws Exception { return json.readTree(r.getResponse().getContentAsString()); }

    Cookie refreshCookie(MvcResult r) { return r.getResponse().getCookie("sh_refresh"); }

    MockHttpServletRequestBuilder refreshWith(Cookie c) {
        return post("/api/v1/auth/refresh").cookie(c).header("X-Requested-With", "fetch");
    }

    @Test void registerThenLoginWorksWithNoEmailStep() throws Exception {
        String u = uniq();
        MvcResult r = register("Ann." + u + "@Example.com", "ann_" + u, "secret123");
        assertEquals(201, r.getResponse().getStatus());
        assertEquals(null, refreshCookie(r));                       // register itself does not sign in
        assertEquals(false, body(r).has("accessToken"));
        assertTrue(body(r).get("recoveryCode").asText().matches("[A-Z2-9]{4}(-[A-Z2-9]{4}){3}"));
        assertEquals(0, outbox.sent.size());                        // nothing is emailed
        String login = "{\"email\":\"ANN." + u + "@example.com\",\"password\":\"secret123\"}";
        mvc.perform(jsonPost("/api/v1/auth/login", "{\"email\":\"ann." + u + "@example.com\",\"password\":\"wrong12345\"}")).andExpect(status().isUnauthorized());
        MvcResult in = mvc.perform(jsonPost("/api/v1/auth/login", login)).andExpect(status().isOk()).andReturn();
        assertEquals("ann." + u + "@example.com", body(in).at("/user/email").asText());   // stored lower-case
        Cookie c = refreshCookie(in);
        assertNotNull(c); assertTrue(c.isHttpOnly()); assertEquals("/api/v1/auth", c.getPath());
        mvc.perform(refreshWith(c)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + body(in).get("accessToken").asText()))
            .andExpect(status().isOk()).andExpect(jsonPath("$.username").value("ann_" + u))
            .andExpect(jsonPath("$.passwordHash").doesNotExist());
    }

    // ---- recovery codes (password reset without email) ----

    String registerWithCode(String email, String username, String password) throws Exception {
        MvcResult r = register(email, username, password);
        assertEquals(201, r.getResponse().getStatus());
        return body(r).get("recoveryCode").asText();
    }

    MvcResult recover(String username, String code, String password, String ip) throws Exception {
        return mvc.perform(post("/api/v1/auth/recover").contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"" + username + "\",\"code\":\"" + code + "\",\"password\":\"" + password + "\"}")
            .with(r -> { r.setRemoteAddr(ip); return r; })).andReturn();
    }

    @Test void aRecoveryCodeResetsThePasswordOnceAndGivesBackANewCode() throws Exception {
        String u = uniq(), user = "rc_" + u, email = "rc" + u + "@x.com";
        String code = registerWithCode(email, user, "secret123");
        Cookie c = refreshCookie(mvc.perform(jsonPost("/api/v1/auth/login", "{\"email\":\"" + email + "\",\"password\":\"secret123\"}")).andReturn());
        // typed in lower case and without the dashes still works
        MvcResult r = recover(user.toUpperCase(), code.toLowerCase().replace("-", " "), "newpass456", "10.1.1.1");
        assertEquals(200, r.getResponse().getStatus());
        String fresh = body(r).get("recoveryCode").asText();
        assertTrue(!fresh.equals(code));
        mvc.perform(jsonPost("/api/v1/auth/login", "{\"email\":\"" + email + "\",\"password\":\"secret123\"}")).andExpect(status().isUnauthorized());
        mvc.perform(jsonPost("/api/v1/auth/login", "{\"email\":\"" + email + "\",\"password\":\"newpass456\"}")).andExpect(status().isOk());
        mvc.perform(refreshWith(c)).andExpect(status().isUnauthorized());                       // old sessions are signed out
        assertEquals(400, recover(user, code, "another789", "10.1.1.2").getResponse().getStatus());   // the old code is spent
        assertEquals(200, recover(user, fresh, "another789", "10.1.1.3").getResponse().getStatus());   // the new one works
    }

    @Test void wrongCodesUnknownNamesAndAccountsWithoutACodeAllLookTheSame() throws Exception {
        String u = uniq(), user = "rd_" + u;
        String code = registerWithCode("rd" + u + "@x.com", user, "secret123");
        String wrong = code.startsWith("AAAA") ? "BBBB-BBBB-BBBB-BBBB" : "AAAA-AAAA-AAAA-AAAA";
        MvcResult a = recover(user, wrong, "newpass456", "10.2.1.1");
        MvcResult b = recover("nobody_" + u, wrong, "newpass456", "10.2.1.2");
        jdbc.update("update users set recovery_code_hash = null where email = ?", "rd" + u + "@x.com");   // an account from before codes existed
        MvcResult d = recover(user, code, "newpass456", "10.2.1.3");
        for (MvcResult r : new MvcResult[] {a, b, d}) {
            assertEquals(400, r.getResponse().getStatus());
            assertEquals("RECOVERY_FAILED", body(r).get("code").asText());
            assertEquals("The username or recovery code is not correct.", body(r).get("message").asText());
        }
    }

    @Test void guessingCodesIsRateLimitedPerUsername() throws Exception {
        String u = uniq(), user = "re_" + u;
        registerWithCode("re" + u + "@x.com", user, "secret123");
        for (int i = 0; i < 5; i++) assertEquals(400, recover(user, "AAAA-AAAA-AAAA-AAAA", "newpass456", "10.3.1." + (i + 1)).getResponse().getStatus());
        assertEquals(429, recover(user, "AAAA-AAAA-AAAA-AAAA", "newpass456", "10.3.1.99").getResponse().getStatus());
    }

    @Test void recoveryChecksTheNewPasswordRules() throws Exception {
        String u = uniq(), user = "rf_" + u;
        String code = registerWithCode("rf" + u + "@x.com", user, "secret123");
        assertEquals(400, recover(user, code, "short", "10.4.1.1").getResponse().getStatus());
        assertEquals(200, recover(user, code, "longenough1", "10.4.1.2").getResponse().getStatus());   // the failed attempt did not spend the code
    }

    @Test void aSignedInPersonCanMakeANewCodeWithTheirPassword() throws Exception {
        String u = uniq(), user = "rg_" + u, email = "rg" + u + "@x.com";
        String old = registerWithCode(email, user, "secret123");
        String token = body(mvc.perform(jsonPost("/api/v1/auth/login", "{\"email\":\"" + email + "\",\"password\":\"secret123\"}")).andReturn()).get("accessToken").asText();
        mvc.perform(post("/api/v1/auth/recovery-code").contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"wrongpass1\"}").header("Authorization", "Bearer " + token)).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/auth/recovery-code").contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"secret123\"}")).andExpect(status().isUnauthorized());   // needs a login
        MvcResult r = mvc.perform(post("/api/v1/auth/recovery-code").contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"secret123\"}").header("Authorization", "Bearer " + token)).andExpect(status().isOk()).andReturn();
        String fresh = body(r).get("recoveryCode").asText();
        assertEquals(400, recover(user, old, "newpass456", "10.5.1.1").getResponse().getStatus());   // the old code was replaced
        assertEquals(200, recover(user, fresh, "newpass456", "10.5.1.2").getResponse().getStatus());
    }

    @Test void theOldVerificationEndpointsAreGone() throws Exception {
        mvc.perform(jsonPost("/api/v1/auth/verify-email", "{\"token\":\"x\"}")).andExpect(status().is4xxClientError());
        mvc.perform(jsonPost("/api/v1/auth/resend-verification", "{\"email\":\"a@x.com\"}")).andExpect(status().is4xxClientError());
    }

    @Test void duplicateEmailAndUsernameAreConflicts() throws Exception {
        String u = uniq();
        register("d" + u + "@x.com", "dup_" + u, "secret123");
        assertEquals(409, register("D" + u + "@x.com", "other_" + u, "secret123").getResponse().getStatus());
        assertEquals(409, register("e" + u + "@x.com", "DUP_" + u, "secret123").getResponse().getStatus());
    }

    @Test void weakPasswordAndBadUsernameRejected() throws Exception {
        String u = uniq();
        assertEquals(400, register("w" + u + "@x.com", "weak_" + u, "short1").getResponse().getStatus());
        assertEquals(400, register("w" + u + "@x.com", "weak_" + u, "nodigitshere").getResponse().getStatus());
        assertEquals(400, register("w" + u + "@x.com", "bad name!", "secret123").getResponse().getStatus());
        assertEquals(400, register("not-an-email", "ok_" + u, "secret123").getResponse().getStatus());
    }

    @Test void wrongPasswordAndUnknownEmailLookIdentical() throws Exception {
        String u = uniq();
        register("a" + u + "@x.com", "a_" + u, "secret123");
        MvcResult wrong = mvc.perform(jsonPost("/api/v1/auth/login", "{\"email\":\"a" + u + "@x.com\",\"password\":\"nope12345\"}")).andExpect(status().isUnauthorized()).andReturn();
        MvcResult unknown = mvc.perform(jsonPost("/api/v1/auth/login", "{\"email\":\"zz" + u + "@x.com\",\"password\":\"nope12345\"}")).andExpect(status().isUnauthorized()).andReturn();
        assertEquals(wrong.getResponse().getContentAsString(), unknown.getResponse().getContentAsString());
    }

    @Test void repeatedFailuresAreRateLimited() throws Exception {
        String u = uniq();
        register("r" + u + "@x.com", "r_" + u, "secret123");
        String bad = "{\"email\":\"r" + u + "@x.com\",\"password\":\"wrong12345\"}";
        for (int i = 0; i < 5; i++) mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content(bad).with(r -> { r.setRemoteAddr("9.9.9.9"); return r; })).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content(bad).with(r -> { r.setRemoteAddr("9.9.9.9"); return r; }))
            .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("RATE_LIMITED"));
    }

    @Test void refreshRotatesAndReuseRevokesFamily() throws Exception {
        String u = uniq();
        Cookie first = refreshCookie(signUp("t" + u + "@x.com", "t_" + u, "secret123"));
        MvcResult second = mvc.perform(refreshWith(first)).andExpect(status().isOk()).andExpect(jsonPath("$.accessToken").exists()).andReturn();
        Cookie c2 = refreshCookie(second);
        assertTrue(!c2.getValue().equals(first.getValue()));
        // new token works
        MvcResult third = mvc.perform(refreshWith(c2)).andExpect(status().isOk()).andReturn();
        // age the first token's revocation beyond the grace window, then replay it: theft signal
        jdbc.update("update refresh_tokens set revoked_at = now() - interval '1 minute' where revoked_at is not null");
        mvc.perform(refreshWith(first)).andExpect(status().isUnauthorized());
        // the whole family is now dead, including the newest token
        mvc.perform(refreshWith(refreshCookie(third))).andExpect(status().isUnauthorized());
    }

    @Test void replayInsideGraceWindowFailsWithoutKillingSession() throws Exception {
        String u = uniq();
        Cookie first = refreshCookie(signUp("g" + u + "@x.com", "g_" + u, "secret123"));
        Cookie newest = refreshCookie(mvc.perform(refreshWith(first)).andExpect(status().isOk()).andReturn());
        mvc.perform(refreshWith(first)).andExpect(status().isUnauthorized());
        mvc.perform(refreshWith(newest)).andExpect(status().isOk());
    }

    @Test void refreshAndLogoutNeedCsrfHeaderAndKnownOrigin() throws Exception {
        String u = uniq();
        Cookie c = refreshCookie(signUp("c" + u + "@x.com", "c_" + u, "secret123"));
        mvc.perform(post("/api/v1/auth/refresh").cookie(c)).andExpect(status().isForbidden());
        mvc.perform(refreshWith(c).header("Origin", "https://evil.example")).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/auth/logout").cookie(c)).andExpect(status().isForbidden());
        mvc.perform(refreshWith(c).header("Origin", "http://localhost:5173")).andExpect(status().isOk());
    }

    @Test void logoutRevokesAndClearsCookie() throws Exception {
        String u = uniq();
        Cookie c = refreshCookie(signUp("l" + u + "@x.com", "l_" + u, "secret123"));
        mvc.perform(post("/api/v1/auth/logout").cookie(c).header("X-Requested-With", "fetch")).andExpect(status().isNoContent()).andExpect(cookie().maxAge("sh_refresh", 0));
        mvc.perform(refreshWith(c)).andExpect(status().isUnauthorized());
    }

    @Test void refreshWithoutCookieIs401() throws Exception {
        mvc.perform(post("/api/v1/auth/refresh").header("X-Requested-With", "fetch")).andExpect(status().isUnauthorized());
    }

    @Test void forgotPasswordIsUniformAndResetWorks() throws Exception {
        String u = uniq();
        Cookie c = refreshCookie(signUp("p" + u + "@x.com", "p_" + u, "secret123"));
        outbox.sent.clear();
        mvc.perform(jsonPost("/api/v1/auth/forgot-password", "{\"email\":\"nobody" + u + "@x.com\"}")).andExpect(status().isAccepted());
        assertEquals(0, outbox.sent.size());
        mvc.perform(jsonPost("/api/v1/auth/forgot-password", "{\"email\":\"p" + u + "@x.com\"}")).andExpect(status().isAccepted());
        assertEquals(1, outbox.sent.size());
        String token = outbox.lastToken();
        mvc.perform(jsonPost("/api/v1/auth/reset-password", "{\"token\":\"" + token + "\",\"password\":\"weak\"}")).andExpect(status().isBadRequest());
        mvc.perform(jsonPost("/api/v1/auth/reset-password", "{\"token\":\"" + token + "\",\"password\":\"newsecret456\"}")).andExpect(status().isNoContent());
        mvc.perform(jsonPost("/api/v1/auth/reset-password", "{\"token\":\"" + token + "\",\"password\":\"another789\"}")).andExpect(status().isBadRequest());
        mvc.perform(jsonPost("/api/v1/auth/login", "{\"email\":\"p" + u + "@x.com\",\"password\":\"secret123\"}")).andExpect(status().isUnauthorized());
        mvc.perform(jsonPost("/api/v1/auth/login", "{\"email\":\"p" + u + "@x.com\",\"password\":\"newsecret456\"}")).andExpect(status().isOk());
        mvc.perform(refreshWith(c)).andExpect(status().isUnauthorized());   // old sessions revoked
    }

    @Test void expiredResetTokenRejected() throws Exception {
        String u = uniq();
        register("x" + u + "@x.com", "x_" + u, "secret123");
        mvc.perform(jsonPost("/api/v1/auth/forgot-password", "{\"email\":\"x" + u + "@x.com\"}"));
        String token = outbox.lastToken();
        jdbc.update("update email_tokens set expires_at = now() - interval '1 minute'");
        mvc.perform(jsonPost("/api/v1/auth/reset-password", "{\"token\":\"" + token + "\",\"password\":\"newsecret456\"}")).andExpect(status().isBadRequest());
    }

    @Test void tokensAreStoredHashedOnly() throws Exception {
        String u = uniq();
        Cookie c = refreshCookie(signUp("h" + u + "@x.com", "h_" + u, "secret123"));
        Integer n = jdbc.queryForObject("select count(*) from refresh_tokens where token_hash = ?", Integer.class, c.getValue());
        assertEquals(0, n);
    }

    @Test void badJwtsAreRejected() throws Exception {
        mvc.perform(get("/api/v1/users/me")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer not.a.jwt")).andExpect(status().isUnauthorized());
        String u = uniq();
        String good = body(signUp("j" + u + "@x.com", "j_" + u, "secret123")).get("accessToken").asText();
        String[] parts = good.split("\\.");
        // tampered payload
        mvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + parts[0] + "." + parts[1] + "x." + parts[2])).andExpect(status().isUnauthorized());
        // signed with a different secret
        var other = new org.springframework.security.oauth2.jwt.NimbusJwtEncoder(new com.nimbusds.jose.jwk.source.ImmutableSecret<>(new javax.crypto.spec.SecretKeySpec("a-completely-different-secret-1234567".getBytes(), "HmacSHA256")));
        var now = java.time.Instant.now();
        var claims = org.springframework.security.oauth2.jwt.JwtClaimsSet.builder().issuer("study-haven").subject(UUID.randomUUID().toString()).issuedAt(now).expiresAt(now.plusSeconds(600)).build();
        String foreign = other.encode(org.springframework.security.oauth2.jwt.JwtEncoderParameters.from(org.springframework.security.oauth2.jwt.JwsHeader.with(org.springframework.security.oauth2.jose.jws.MacAlgorithm.HS256).build(), claims)).getTokenValue();
        mvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + foreign)).andExpect(status().isUnauthorized());
        // expired
        var expired = org.springframework.security.oauth2.jwt.JwtClaimsSet.builder().issuer("study-haven").subject(UUID.randomUUID().toString()).issuedAt(now.minusSeconds(3600)).expiresAt(now.minusSeconds(1800)).build();
        var sameKey = new org.springframework.security.oauth2.jwt.NimbusJwtEncoder(new com.nimbusds.jose.jwk.source.ImmutableSecret<>(new javax.crypto.spec.SecretKeySpec("test-only-secret-test-only-secret-0123456789".getBytes(), "HmacSHA256")));
        String old = sameKey.encode(org.springframework.security.oauth2.jwt.JwtEncoderParameters.from(org.springframework.security.oauth2.jwt.JwsHeader.with(org.springframework.security.oauth2.jose.jws.MacAlgorithm.HS256).build(), expired)).getTokenValue();
        mvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + old)).andExpect(status().isUnauthorized());
    }

    @Test void profileSettingsAndPublicProfile() throws Exception {
        String u = uniq(), v = uniq();
        JsonNode a = body(signUp("pa" + u + "@x.com", "pa_" + u, "secret123"));
        JsonNode b = body(signUp("pb" + v + "@x.com", "pb_" + v, "secret123"));
        String ta = "Bearer " + a.get("accessToken").asText();

        mvc.perform(patch("/api/v1/users/me").header("Authorization", ta).contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"pb_" + v.toUpperCase() + "\"}")).andExpect(status().isConflict());
        mvc.perform(patch("/api/v1/users/me").header("Authorization", ta).contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"bad name\"}")).andExpect(status().isBadRequest());
        mvc.perform(patch("/api/v1/users/me").header("Authorization", ta).contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\"Ann A\",\"avatarId\":\"fox-2\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.displayName").value("Ann A")).andExpect(jsonPath("$.username").value("pa_" + u));

        mvc.perform(get("/api/v1/users/" + b.at("/user/id").asText() + "/profile").header("Authorization", ta))
            .andExpect(status().isOk()).andExpect(jsonPath("$.username").value("pb_" + v)).andExpect(jsonPath("$.email").doesNotExist());
        mvc.perform(get("/api/v1/users/" + UUID.randomUUID() + "/profile").header("Authorization", ta)).andExpect(status().isNotFound());

        mvc.perform(get("/api/v1/settings").header("Authorization", ta)).andExpect(status().isOk()).andExpect(jsonPath("$.timerFocusMin").value(25)).andExpect(jsonPath("$.theme").value("system"));
        mvc.perform(patch("/api/v1/settings").header("Authorization", ta).contentType(MediaType.APPLICATION_JSON).content("{\"theme\":\"dark\",\"timerFocusMin\":50,\"masterVolume\":0.25}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.theme").value("dark")).andExpect(jsonPath("$.timerFocusMin").value(50)).andExpect(jsonPath("$.timerShortMin").value(5));
        for (String bad : new String[] {"{\"theme\":\"neon\"}", "{\"timerFocusMin\":0}", "{\"timerFocusMin\":601}", "{\"masterVolume\":1.5}", "{\"timerSessions\":100}", "{\"timezone\":\"Mars/Base\"}"})
            mvc.perform(patch("/api/v1/settings").header("Authorization", ta).contentType(MediaType.APPLICATION_JSON).content(bad)).andExpect(status().isBadRequest());
        // settings are per user
        String tb = "Bearer " + b.get("accessToken").asText();
        mvc.perform(get("/api/v1/settings").header("Authorization", tb)).andExpect(jsonPath("$.theme").value("system"));
    }
}
