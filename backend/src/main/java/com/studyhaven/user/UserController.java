package com.studyhaven.user;

import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
public class UserController {
    private final UserService users;
    public UserController(UserService users) { this.users = users; }

    public static UUID id(Jwt jwt) { return UUID.fromString(jwt.getSubject()); }

    @GetMapping("/users/me") public UserDtos.Me me(@AuthenticationPrincipal Jwt jwt) { return users.me(id(jwt)); }
    @PatchMapping("/users/me") public UserDtos.Me update(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody UserDtos.UpdateMe req) { return users.update(id(jwt), req); }
    @GetMapping("/users/{id}/profile") public UserDtos.PublicProfile profile(@PathVariable UUID id) { return users.publicProfile(id); }
    @GetMapping("/settings") public UserDtos.SettingsView settings(@AuthenticationPrincipal Jwt jwt) { return users.settings(id(jwt)); }
    @PatchMapping("/settings") public UserDtos.SettingsView updateSettings(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody UserDtos.UpdateSettings req) { return users.updateSettings(id(jwt), req); }
}
