package com.studyhaven.furniture;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.studyhaven.realtime.RoomBroadcaster;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class FurnitureIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @SpyBean RoomBroadcaster broadcaster;
    String ta, tb, ida;
    static final double Q = Math.PI / 2;

    @BeforeEach void setUp() throws Exception {
        jdbc.update("delete from users");
        ta = login("a"); tb = login("b");
        ida = jdbc.queryForObject("select id::text from users where email = 'a@x.com'", String.class);
    }
    String login(String n) throws Exception {
        String body = "{\"email\":\"" + n + "@x.com\",\"username\":\"user_" + n + "\",\"password\":\"secret123\"}";
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(body).with(r -> { r.setRemoteAddr("10.8." + (int) (Math.random() * 250) + ".2"); return r; })).andExpect(status().isCreated());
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
    void coins(String email, long n) { jdbc.update("update user_profiles set coins = ? where user_id = (select id from users where email = ?)", n, email); }
    long coinsOf(String email) { return jdbc.queryForObject("select coins from user_profiles where user_id = (select id from users where email = ?)", Long.class, email); }
    String furniture(String assetPath) { return jdbc.queryForObject("select id::text from furniture_items where asset_path = ?", String.class, assetPath); }
    /** Buys an item for the person (giving them the coins first) and returns the inventory id. */
    String own(String token, String email, String asset) throws Exception {
        coins(email, 1000);
        return body(send(post("/api/v1/furniture/purchase"), token, "{\"furnitureId\":\"" + furniture(asset) + "\"}").andExpect(status().isCreated())).get("inventoryId").asText();
    }
    ResultActions place(String t, String path, String inv, double x, double z, double rot) throws Exception {
        return send(put(path + "/" + inv), t, String.format(Locale.ROOT, "{\"x\":%f,\"z\":%f,\"rotationY\":%f}", x, z, rot));
    }
    static final String ME = "/api/v1/users/me/room/furniture";
    String newRoom(String t) throws Exception { return body(send(post("/api/v1/rooms"), t, "{\"name\":\"R\",\"type\":\"public\",\"maximumMembers\":5}").andExpect(status().isCreated())).get("id").asText(); }

    // ---------- shop ----------

    @Test void theCatalogueHasTwelveFurnitureAndSevenCatItemsAndNothingIsOwnedAtFirst() throws Exception {
        JsonNode c = body(send(get("/api/v1/furniture"), ta, null).andExpect(status().isOk()));
        assertEquals(19, c.size());   // 12 furniture + 7 cat items
        long furn = 0; for (JsonNode i : c) if (i.get("kind").asText().equals("furniture")) furn++;
        assertEquals(12, furn);
        for (JsonNode i : c) assertFalse(i.get("owned").asBoolean());
        assertEquals(0, body(send(get("/api/v1/inventory"), ta, null)).size());
    }

    @Test void buyingTakesTheCoinsRecordsItAndMarksItOwned() throws Exception {
        coins("a@x.com", 100);
        JsonNode r = body(send(post("/api/v1/furniture/purchase"), ta, "{\"furnitureId\":\"" + furniture("cushion") + "\"}").andExpect(status().isCreated()));
        assertEquals(70, r.get("coinsLeft").asLong()); assertEquals(70, coinsOf("a@x.com"));
        assertEquals(1, jdbc.queryForObject("select count(*) from reward_transactions where transaction_type = 'purchase' and amount = 30 and currency_type = 'coins'", Integer.class));
        JsonNode inv = body(send(get("/api/v1/inventory"), ta, null));
        assertEquals(1, inv.size()); assertFalse(inv.get(0).get("placed").asBoolean());
        boolean owned = false;
        for (JsonNode i : body(send(get("/api/v1/furniture"), ta, null))) if (i.get("assetPath").asText().equals("cushion")) owned = i.get("owned").asBoolean();
        assertTrue(owned);
        assertEquals(0, body(send(get("/api/v1/inventory"), tb, null)).size());    // nobody else's
    }

    @Test void buyingTheSameThingTwiceIsRefusedAndChargesOnce() throws Exception {
        coins("a@x.com", 100);
        String b = "{\"furnitureId\":\"" + furniture("cushion") + "\"}";
        send(post("/api/v1/furniture/purchase"), ta, b).andExpect(status().isCreated());
        send(post("/api/v1/furniture/purchase"), ta, b).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ALREADY_OWNED"));
        assertEquals(70, coinsOf("a@x.com"));
    }

    @Test void notEnoughCoinsIsRefusedAndNothingChanges() throws Exception {
        coins("a@x.com", 119);
        send(post("/api/v1/furniture/purchase"), ta, "{\"furnitureId\":\"" + furniture("armchair") + "\"}").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("NOT_ENOUGH_COINS"));
        assertEquals(119, coinsOf("a@x.com"));
        assertEquals(0, body(send(get("/api/v1/inventory"), ta, null)).size());
        coins("a@x.com", 120);
        send(post("/api/v1/furniture/purchase"), ta, "{\"furnitureId\":\"" + furniture("armchair") + "\"}").andExpect(status().isCreated());
        assertEquals(0, coinsOf("a@x.com"));
    }

    @Test void unknownOrUnavailableItemsAreNotFound() throws Exception {
        coins("a@x.com", 500);
        send(post("/api/v1/furniture/purchase"), ta, "{\"furnitureId\":\"" + UUID.randomUUID() + "\"}").andExpect(status().isNotFound());
        jdbc.update("update furniture_items set available = false where asset_path = 'crate'");
        try { send(post("/api/v1/furniture/purchase"), ta, "{\"furnitureId\":\"" + furniture("crate") + "\"}").andExpect(status().isNotFound()); }
        finally { jdbc.update("update furniture_items set available = true"); }
        send(post("/api/v1/furniture/purchase"), ta, "{}").andExpect(status().isBadRequest());
    }

    @Test void twoPurchasesAtOnceCannotSpendTheSameCoinsTwice() throws Exception {
        coins("a@x.com", 100);   // enough for one of the two 70/60 items, not both
        String b1 = "{\"furnitureId\":\"" + furniture("floor-lamp") + "\"}", b2 = "{\"furnitureId\":\"" + furniture("side-table") + "\"}";
        List<Integer> codes = Collections.synchronizedList(new ArrayList<>());
        Thread t1 = new Thread(() -> { try { codes.add(send(post("/api/v1/furniture/purchase"), ta, b1).andReturn().getResponse().getStatus()); } catch (Exception e) { codes.add(-1); } });
        Thread t2 = new Thread(() -> { try { codes.add(send(post("/api/v1/furniture/purchase"), ta, b2).andReturn().getResponse().getStatus()); } catch (Exception e) { codes.add(-1); } });
        t1.start(); t2.start(); t1.join(); t2.join();
        Collections.sort(codes);
        assertEquals(List.of(201, 409), codes);
        assertTrue(coinsOf("a@x.com") >= 30);
    }

    // ---------- personal room ----------

    @Test void youCanOnlyPlaceWhatYouOwn() throws Exception {
        String inv = own(ta, "a@x.com", "cushion");
        place(tb, ME, inv, 0, 0, 0).andExpect(status().isNotFound());
        place(ta, ME, UUID.randomUUID().toString(), 0, 0, 0).andExpect(status().isNotFound());
        place(ta, ME, inv, 0, 0, 0).andExpect(status().isOk());
    }

    @Test void placingMovingAndRemovingAnItemInYourOwnRoom() throws Exception {
        String inv = own(ta, "a@x.com", "armchair");
        JsonNode p = body(place(ta, ME, inv, 1.5, -1, Q).andExpect(status().isOk()));
        assertEquals(1.5, p.get("x").asDouble(), 1e-9); assertEquals(Q, p.get("rotationY").asDouble(), 1e-9);
        place(ta, ME, inv, -2, 2, 0).andExpect(status().isOk());                        // moving replaces the old spot
        JsonNode list = body(send(get(ME), ta, null));
        assertEquals(1, list.size()); assertEquals(-2, list.get(0).get("x").asDouble(), 1e-9);
        assertEquals("armchair", list.get(0).get("assetPath").asText());
        assertEquals(0, body(send(get(ME), tb, null)).size());                          // private to the owner
        assertTrue(body(send(get("/api/v1/inventory"), ta, null)).get(0).get("placed").asBoolean());
        send(delete(ME + "/" + inv), ta, null).andExpect(status().isNoContent());
        assertEquals(0, body(send(get(ME), ta, null)).size());
        assertFalse(body(send(get("/api/v1/inventory"), ta, null)).get(0).get("placed").asBoolean());
    }

    @Test void itemsMustStayInsideTheRoomAndTurnInQuarterTurns() throws Exception {
        String shelf = own(ta, "a@x.com", "bookshelf");     // 1.4 x 0.5
        place(ta, ME, shelf, 4.3, 0, 0).andExpect(status().isOk());                          // 4.3 + 0.7 = 5.0, exactly against the wall
        place(ta, ME, shelf, 4.4, 0, 0).andExpect(status().isBadRequest());
        place(ta, ME, shelf, 4.7, 3.2, Q).andExpect(status().isOk());                        // turned: half-width 0.25, half-depth 0.7 -> 4.75 and 3.3 fit
        place(ta, ME, shelf, 4.8, 0, Q).andExpect(status().isBadRequest());
        place(ta, ME, shelf, 0, 3.4, Q).andExpect(status().isBadRequest());
        place(ta, ME, shelf, 0, 0, 0.7).andExpect(status().isBadRequest());                  // not a quarter turn
        place(ta, ME, shelf, 0, 0, 4 * Q + Q).andExpect(status().isOk());                     // a full extra turn is normalised
        assertEquals(Q, body(send(get(ME), ta, null)).get(0).get("rotationY").asDouble(), 1e-9);
        send(put(ME + "/" + shelf), ta, "{\"z\":1}").andExpect(status().isBadRequest());   // no x
    }

    @Test void solidItemsCannotOverlapButRugsAndCatBedsCan() throws Exception {
        String chair = own(ta, "a@x.com", "armchair"), table = own(ta, "a@x.com", "side-table"), rug = own(ta, "a@x.com", "round-rug"), bed = own(ta, "a@x.com", "cat-bed");
        place(ta, ME, chair, 0, 0, 0).andExpect(status().isOk());
        place(ta, ME, table, 0.5, 0, 0).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("OVERLAP"));   // 0.8 apart, needs 0.8+: edge case below
        place(ta, ME, table, 0.8, 0, 0).andExpect(status().isOk());                          // touching edges is fine
        place(ta, ME, rug, 0, 0, 0).andExpect(status().isOk());                              // a rug goes under anything
        place(ta, ME, bed, 0, 0, 0).andExpect(status().isOk());
        place(ta, ME, chair, 0.8, 0, 0).andExpect(status().isConflict());                    // and a solid item still can't land on the table
        place(ta, ME, chair, 0, 0, Q).andExpect(status().isOk());                            // an item can be moved over its own old spot
    }

    // ---------- shared rooms ----------

    @Test void onlyTheHostEditsASharedRoomAndEveryMemberSeesIt() throws Exception {
        String room = newRoom(ta), path = "/api/v1/rooms/" + room + "/furniture";
        send(post("/api/v1/rooms/" + room + "/join"), tb, null).andExpect(status().is2xxSuccessful());
        String lamp = own(ta, "a@x.com", "floor-lamp"), bedB = own(tb, "b@x.com", "cushion");
        place(ta, path, lamp, 2, 2, 0).andExpect(status().isOk());
        assertEquals(1, body(send(get(path), tb, null)).size());                           // members see the host's furniture
        place(tb, path, bedB, 0, 0, 0).andExpect(status().isForbidden());                    // but only the host edits
        send(delete(path + "/" + lamp), tb, null).andExpect(status().isForbidden());
        // the room layout is separate from the personal one
        assertEquals(0, body(send(get(ME), ta, null)).size());
        // a stranger can't even see it
        String tc = login("c");
        send(get(path), tc, null).andExpect(status().isNotFound());
        place(tc, path, lamp, 0, 0, 0).andExpect(status().isNotFound());
        send(delete(path + "/" + lamp), ta, null).andExpect(status().isNoContent());
        assertEquals(0, body(send(get(path), tb, null)).size());
    }

    @Test void anItemLivesInOnePlaceAtATime() throws Exception {
        String room = newRoom(ta), path = "/api/v1/rooms/" + room + "/furniture";
        String lamp = own(ta, "a@x.com", "floor-lamp");
        place(ta, ME, lamp, 1, 1, 0).andExpect(status().isOk());
        place(ta, path, lamp, 2, 2, 0).andExpect(status().isOk());
        assertEquals(0, body(send(get(ME), ta, null)).size());
        assertEquals(1, body(send(get(path), ta, null)).size());
        assertEquals(room, body(send(get("/api/v1/inventory"), ta, null)).get(0).get("placedInRoom").asText());
        place(ta, ME, lamp, 1, 1, 0).andExpect(status().isOk());
        assertEquals(0, body(send(get(path), ta, null)).size());
    }

    @Test void sharedRoomsAlsoRefuseOverlap() throws Exception {
        String room = newRoom(ta), path = "/api/v1/rooms/" + room + "/furniture";
        String chair = own(ta, "a@x.com", "armchair"), crate = own(ta, "a@x.com", "crate");
        place(ta, path, chair, 0, 0, 0).andExpect(status().isOk());
        place(ta, path, crate, 0.4, 0, 0).andExpect(status().isConflict());
        place(ta, ME, crate, 0.4, 0, 0).andExpect(status().isOk());                          // the personal room is a different place
    }

    @Test void changesInASharedRoomAreAnnouncedToTheRoom() throws Exception {
        String room = newRoom(ta), path = "/api/v1/rooms/" + room + "/furniture";
        String lamp = own(ta, "a@x.com", "floor-lamp");
        place(ta, path, lamp, 2, 2, 0).andExpect(status().isOk());
        place(ta, path, lamp, 3, 2, 0).andExpect(status().isOk());
        send(delete(path + "/" + lamp), ta, null).andExpect(status().isNoContent());
        for (String action : List.of("placed", "removed"))
            verify(broadcaster, atLeastOnce()).publish(argThat(e -> e.type().equals("furniture.updated") && e.roomId().toString().equals(room) && ((Map<?, ?>) e.payload()).get("action").equals(action)));
        // personal rooms are private: nothing is broadcast
        String sofa = own(ta, "a@x.com", "cushion");
        org.mockito.Mockito.clearInvocations(broadcaster);
        place(ta, ME, sofa, 0, 0, 0).andExpect(status().isOk());
        verify(broadcaster, org.mockito.Mockito.never()).publish(argThat(e -> e.type().equals("furniture.updated")));
    }

    @Test void whenTheHostLeavesTheirFurnitureGoesBackToTheirInventory() throws Exception {
        String room = newRoom(ta), path = "/api/v1/rooms/" + room + "/furniture";
        send(post("/api/v1/rooms/" + room + "/join"), tb, null).andExpect(status().is2xxSuccessful());
        String lamp = own(ta, "a@x.com", "floor-lamp");
        place(ta, path, lamp, 2, 2, 0).andExpect(status().isOk());
        send(post("/api/v1/rooms/" + room + "/leave"), ta, null).andExpect(status().isNoContent());
        assertEquals(0, body(send(get(path), tb, null)).size());                            // b (now host) sees an empty room
        JsonNode inv = body(send(get("/api/v1/inventory"), ta, null));
        assertEquals(1, inv.size()); assertFalse(inv.get(0).get("placed").asBoolean());      // still owned
        verify(broadcaster, atLeastOnce()).publish(argThat(e -> e.type().equals("furniture.updated") && ((Map<?, ?>) e.payload()).get("action").equals("reset")));
        send(delete("/api/v1/rooms/" + room + "/furniture/" + lamp), ta, null).andExpect(status().isNotFound());   // a is no longer a member
    }

    // ---------- cat items (10d) ----------

    String saveCat(String t) throws Exception { return body(send(put("/api/v1/cats/me"), t, "{\"variantId\":1,\"name\":\"Mochi\"}").andExpect(status().isOk())).get("id").asText(); }

    @Test void catItemsAreBoughtLikeFurnitureButCannotBePlacedInARoom() throws Exception {
        String pate = own(ta, "a@x.com", "food-pate");
        place(ta, ME, pate, 0, 0, 0).andExpect(status().isBadRequest());
        String room = newRoom(ta);
        place(ta, "/api/v1/rooms/" + room + "/furniture", pate, 0, 0, 0).andExpect(status().isBadRequest());
        JsonNode inv = body(send(get("/api/v1/inventory"), ta, null));
        assertEquals("food", inv.get(0).get("kind").asText()); assertEquals(5, inv.get(0).get("effect").asInt()); assertFalse(inv.get(0).get("equipped").asBoolean());
    }

    @Test void equippingFoodWaterAndAToyAndTakingThemOff() throws Exception {
        String cat = saveCat(ta);
        JsonNode none = body(send(get("/api/v1/cats/me/items"), ta, null).andExpect(status().isOk()));
        assertTrue(none.get("food").isNull() && none.get("water").isNull() && none.get("toy").isNull());
        own(ta, "a@x.com", "food-salmon"); own(ta, "a@x.com", "water-spring"); own(ta, "a@x.com", "toy-mouse");
        String body = "{\"food\":\"" + furniture("food-salmon") + "\",\"water\":\"" + furniture("water-spring") + "\",\"toy\":\"" + furniture("toy-mouse") + "\"}";
        JsonNode r = body(send(patch("/api/v1/cats/" + cat + "/items"), ta, body).andExpect(status().isOk()));
        assertEquals("food-salmon", r.get("food").get("assetPath").asText()); assertEquals(10, r.get("food").get("effect").asInt());
        assertEquals(3, r.get("water").get("effect").asInt()); assertEquals("toy-mouse", r.get("toy").get("assetPath").asText());
        assertEquals("toy-mouse", body(send(get("/api/v1/cats/me/items"), ta, null)).get("toy").get("assetPath").asText());
        assertTrue(body(send(get("/api/v1/inventory"), ta, null)).findValues("equipped").stream().anyMatch(JsonNode::asBoolean));
        // a field that is left out stays as it was; null takes it off
        JsonNode r2 = body(send(patch("/api/v1/cats/" + cat + "/items"), ta, "{\"toy\":null}").andExpect(status().isOk()));
        assertTrue(r2.get("toy").isNull()); assertFalse(r2.get("food").isNull());
        // switching food replaces the old one
        own(ta, "a@x.com", "food-pate");
        JsonNode r3 = body(send(patch("/api/v1/cats/" + cat + "/items"), ta, "{\"food\":\"" + furniture("food-pate") + "\"}").andExpect(status().isOk()));
        assertEquals("food-pate", r3.get("food").get("assetPath").asText());
    }

    @Test void youCanOnlyEquipWhatYouOwnInTheRightSlot() throws Exception {
        String cat = saveCat(ta);
        coins("a@x.com", 1000);
        send(patch("/api/v1/cats/" + cat + "/items"), ta, "{\"food\":\"" + furniture("food-pate") + "\"}").andExpect(status().isNotFound());   // not owned
        own(ta, "a@x.com", "toy-yarn"); own(ta, "a@x.com", "armchair");
        send(patch("/api/v1/cats/" + cat + "/items"), ta, "{\"food\":\"" + furniture("toy-yarn") + "\"}").andExpect(status().isBadRequest());     // a toy is not food
        send(patch("/api/v1/cats/" + cat + "/items"), ta, "{\"toy\":\"" + furniture("armchair") + "\"}").andExpect(status().isBadRequest());     // furniture is not a toy
        send(patch("/api/v1/cats/" + cat + "/items"), ta, "{\"toy\":\"nope\"}").andExpect(status().isBadRequest());
        // someone else's cat is not found, and so is trying with someone else's purchase
        String tb2 = tb; saveCat(tb2);
        send(patch("/api/v1/cats/" + cat + "/items"), tb2, "{\"toy\":null}").andExpect(status().isNotFound());
        own(tb2, "b@x.com", "toy-bell");
        String bcat = body(send(get("/api/v1/cats/me"), tb2, null)).get("id").asText();
        send(patch("/api/v1/cats/" + bcat + "/items"), tb2, "{\"toy\":\"" + furniture("toy-yarn") + "\"}").andExpect(status().isNotFound());       // yarn ball is a's
    }

    @Test void withNoCatThereAreNoItemsToEquip() throws Exception {
        send(get("/api/v1/cats/me/items"), ta, null).andExpect(status().isNotFound());
    }

    @Test void everyRoomLookHasItsOwnFurnitureLayout() throws Exception {
        String theme = "/api/v1/users/me/room/theme";
        assertEquals("study", body(send(get(theme), ta, null).andExpect(status().isOk())).get("theme").asText());
        String inv = own(ta, "a@x.com", "armchair");
        place(ta, ME, inv, 0, 0, 0).andExpect(status().isOk());
        assertEquals(1, body(send(get(ME), ta, null)).size());
        send(put(theme), ta, "{\"theme\":\"library\"}").andExpect(status().isOk()).andExpect(jsonPath("$.theme").value("library"));
        assertEquals("library", body(send(get(theme), ta, null)).get("theme").asText());
        assertEquals(0, body(send(get(ME), ta, null)).size(), "the library starts empty");
        // the same spot is free in the library, and the item moves there from the study room
        place(ta, ME, inv, 0, 0, 0).andExpect(status().isOk());
        assertEquals(1, body(send(get(ME), ta, null)).size());
        send(put(theme), ta, "{\"theme\":\"study\"}").andExpect(status().isOk());
        assertEquals(0, body(send(get(ME), ta, null)).size(), "an item lives in one place at a time");
        // each look is its own room: a second item can take a spot another look uses
        String other = own(ta, "a@x.com", "beanbag");
        place(ta, ME, other, 0, 0, 0).andExpect(status().isOk());
        send(put(theme), ta, "{\"theme\":\"cafe\"}").andExpect(status().isOk());
        place(ta, ME, inv, 0, 0, 0).andExpect(status().isOk());
    }

    @Test void onlyKnownRoomLooksAreAccepted() throws Exception {
        String theme = "/api/v1/users/me/room/theme";
        send(put(theme), ta, "{\"theme\":\"castle\"}").andExpect(status().isBadRequest());
        send(put(theme), ta, "{}").andExpect(status().isBadRequest());
        assertEquals("study", body(send(get(theme), ta, null)).get("theme").asText());
        send(post("/api/v1/rooms"), ta, "{\"name\":\"R\",\"type\":\"public\",\"maximumMembers\":5,\"theme\":\"castle\"}").andExpect(status().isBadRequest());
    }

    @Test void theHostPicksTheLookOfASharedRoomWhenCreatingIt() throws Exception {
        JsonNode plain = body(send(post("/api/v1/rooms"), ta, "{\"name\":\"Plain\",\"type\":\"public\",\"maximumMembers\":5}").andExpect(status().isCreated()));
        assertEquals("study", plain.get("theme").asText());
        JsonNode fancy = body(send(post("/api/v1/rooms"), ta, "{\"name\":\"Roof\",\"type\":\"public\",\"maximumMembers\":5,\"theme\":\"rooftop\"}").andExpect(status().isCreated()));
        assertEquals("rooftop", fancy.get("theme").asText());
        send(post("/api/v1/rooms/" + fancy.get("id").asText() + "/join"), tb, null).andExpect(status().isOk()).andExpect(jsonPath("$.theme").value("rooftop"));
        send(get("/api/v1/rooms/" + fancy.get("id").asText()), tb, null).andExpect(jsonPath("$.theme").value("rooftop"));
    }

    @Test void requestsNeedALogin() throws Exception {
        mvc.perform(get("/api/v1/furniture")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/furniture/purchase").contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
        mvc.perform(get(ME)).andExpect(status().isUnauthorized());
    }
}
