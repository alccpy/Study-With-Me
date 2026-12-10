package com.studyhaven.sound;

import static com.studyhaven.user.UserController.id;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** Not in the original API list; added with the user's approval so saved mixes follow the account. */
@RestController
@RequestMapping("/api/v1/sound-presets")
public class SoundPresetController {
    private final SoundPresetService presets;
    public SoundPresetController(SoundPresetService presets) { this.presets = presets; }

    @GetMapping public List<SoundDtos.PresetView> list(@AuthenticationPrincipal Jwt jwt) { return presets.list(id(jwt)); }

    @PostMapping public ResponseEntity<SoundDtos.PresetView> create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SoundDtos.CreatePreset r) {
        SoundDtos.CreateResult res = presets.create(id(jwt), r);
        return ResponseEntity.status(res.created() ? HttpStatus.CREATED : HttpStatus.OK).body(res.preset());
    }
    @DeleteMapping("/{presetId}") public ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID presetId) { presets.delete(id(jwt), presetId); return ResponseEntity.noContent().build(); }
}
