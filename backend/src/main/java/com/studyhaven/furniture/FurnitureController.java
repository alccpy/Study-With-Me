package com.studyhaven.furniture;

import static com.studyhaven.user.UserController.id;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class FurnitureController {
    private final FurnitureService svc;
    public FurnitureController(FurnitureService svc) { this.svc = svc; }

    @GetMapping("/furniture") public List<FurnitureService.Item> catalogue(@AuthenticationPrincipal Jwt jwt) { return svc.catalogue(id(jwt)); }
    @GetMapping("/inventory") public List<FurnitureService.OwnedItem> inventory(@AuthenticationPrincipal Jwt jwt) { return svc.inventory(id(jwt)); }
    @PostMapping("/furniture/purchase") @ResponseStatus(HttpStatus.CREATED)
    public FurnitureService.Purchase purchase(@AuthenticationPrincipal Jwt jwt, @RequestBody Map<String, UUID> body) { return svc.purchase(id(jwt), body == null ? null : body.get("furnitureId")); }

    @GetMapping("/users/me/room/theme") public Map<String, String> theme(@AuthenticationPrincipal Jwt jwt) { return Map.of("theme", svc.theme(id(jwt))); }
    @PutMapping("/users/me/room/theme")
    public Map<String, String> setTheme(@AuthenticationPrincipal Jwt jwt, @RequestBody Map<String, String> body) { return Map.of("theme", svc.setTheme(id(jwt), body == null ? null : body.get("theme"))); }

    @GetMapping("/users/me/room/furniture") public List<FurnitureService.Placed> personal(@AuthenticationPrincipal Jwt jwt) { return svc.personal(id(jwt)); }
    @PutMapping("/users/me/room/furniture/{inventoryId}")
    public FurnitureService.Placed placePersonal(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID inventoryId, @RequestBody FurnitureService.Place body) { return svc.place(id(jwt), null, inventoryId, body); }
    @DeleteMapping("/users/me/room/furniture/{inventoryId}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removePersonal(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID inventoryId) { svc.remove(id(jwt), null, inventoryId); }

    @GetMapping("/rooms/{roomId}/furniture") public List<FurnitureService.Placed> shared(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId) { return svc.shared(id(jwt), roomId); }
    @PutMapping("/rooms/{roomId}/furniture/{inventoryId}")
    public FurnitureService.Placed placeShared(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId, @PathVariable UUID inventoryId, @RequestBody FurnitureService.Place body) { return svc.place(id(jwt), roomId, inventoryId, body); }
    @DeleteMapping("/rooms/{roomId}/furniture/{inventoryId}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeShared(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId, @PathVariable UUID inventoryId) { svc.remove(id(jwt), roomId, inventoryId); }
}
