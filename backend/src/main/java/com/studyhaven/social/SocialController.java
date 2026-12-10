package com.studyhaven.social;

import static com.studyhaven.user.UserController.id;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class SocialController {
    private final FriendService friends;
    private final RoomService rooms;
    public SocialController(FriendService friends, RoomService rooms) { this.friends = friends; this.rooms = rooms; }

    // ---- friends ----
    @GetMapping("/friends") public SocialDtos.FriendList friends(@AuthenticationPrincipal Jwt jwt) { return friends.list(id(jwt)); }
    @PostMapping("/friends/requests")
    public ResponseEntity<SocialDtos.RequestResult> request(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SocialDtos.FriendRequestBody b) {
        SocialDtos.RequestResult r = friends.request(id(jwt), b.username());
        return ResponseEntity.status(r.status().equals("pending") ? HttpStatus.CREATED : HttpStatus.OK).body(r);
    }
    @PatchMapping("/friends/requests/{requestId}")
    public ResponseEntity<Void> answer(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID requestId, @Valid @RequestBody SocialDtos.Decision d) { friends.answer(id(jwt), requestId, d.action()); return ResponseEntity.noContent().build(); }
    @DeleteMapping("/friends/{friendId}")
    public ResponseEntity<Void> remove(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID friendId) { friends.remove(id(jwt), friendId); return ResponseEntity.noContent().build(); }

    // ---- rooms ----
    @PostMapping("/rooms") @ResponseStatus(HttpStatus.CREATED)
    public SocialDtos.RoomView create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SocialDtos.CreateRoom b) { return rooms.create(id(jwt), b); }
    @GetMapping("/rooms") public List<SocialDtos.RoomView> rooms(@AuthenticationPrincipal Jwt jwt) { return rooms.list(id(jwt)); }
    @GetMapping("/rooms/{roomId}") public SocialDtos.RoomView room(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId) { return rooms.get(id(jwt), roomId); }
    @PostMapping("/rooms/{roomId}/join")
    public SocialDtos.RoomView join(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId, @Valid @RequestBody(required = false) SocialDtos.JoinBody b) { return rooms.join(id(jwt), roomId, b == null ? null : b.code()); }
    /** Not in the original API list: joins with a room code or an invitation code. */
    @PostMapping("/rooms/join-by-code") public SocialDtos.RoomView joinByCode(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SocialDtos.CodeBody b) { return rooms.joinByCode(id(jwt), b.code()); }
    @PostMapping("/rooms/{roomId}/leave")
    public ResponseEntity<Void> leave(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId) { rooms.leave(id(jwt), roomId); return ResponseEntity.noContent().build(); }
    @PostMapping("/rooms/{roomId}/invitations") @ResponseStatus(HttpStatus.CREATED)
    public SocialDtos.InvitationView invite(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId, @Valid @RequestBody SocialDtos.InviteBody b) { return rooms.invite(id(jwt), roomId, b.username()); }

    // ---- invitations you received (not in the original API list) ----
    @GetMapping("/invitations") public List<SocialDtos.InvitationView> invitations(@AuthenticationPrincipal Jwt jwt) { return rooms.invitations(id(jwt)); }
    @PatchMapping("/invitations/{invitationId}")
    public ResponseEntity<SocialDtos.RoomView> answerInvitation(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID invitationId, @Valid @RequestBody SocialDtos.Decision d) {
        SocialDtos.RoomView v = rooms.answer(id(jwt), invitationId, d.action());
        return v == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(v);
    }
}
