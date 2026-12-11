package com.studyhaven.character;

import com.studyhaven.realtime.PresenceService;
import com.studyhaven.realtime.RoomBroadcaster;
import com.studyhaven.realtime.RoomEvent;
import jakarta.validation.Valid;
import java.util.Map;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/users/me/appearance")
public class AppearanceController {
    public record View(Look look) {}
    private final AppearanceService appearance;
    private final PresenceService presence;
    private final RoomBroadcaster out;
    public AppearanceController(AppearanceService appearance, PresenceService presence, RoomBroadcaster out) { this.appearance = appearance; this.presence = presence; this.out = out; }

    @GetMapping public View get(@AuthenticationPrincipal Jwt jwt) { return new View(appearance.get(UUID.fromString(jwt.getSubject()))); }

    /** Saves the look and, if the person is standing in a room right now, tells everyone there so their character changes at once. */
    @PutMapping public View put(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody Look look) {
        UUID me = UUID.fromString(jwt.getSubject());
        appearance.save(me, look);
        for (UUID room : presence.setLook(me, look)) out.publish(RoomEvent.of("player.look.updated", room, me, Map.of("look", look)));
        return new View(look);
    }
}
