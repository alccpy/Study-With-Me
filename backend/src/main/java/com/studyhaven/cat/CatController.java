package com.studyhaven.cat;

import static com.studyhaven.user.UserController.id;

import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/cats")
public class CatController {
    private final CatService cats;
    public CatController(CatService cats) { this.cats = cats; }

    @GetMapping("/me") public CatDtos.CatView mine(@AuthenticationPrincipal Jwt jwt) { return cats.mine(id(jwt)); }
    /** Not in the original API list: chooses the variant and name (and saves the cat's state). Creates the cat on the first call. */
    @PutMapping("/me") public CatDtos.CatView save(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody CatDtos.SaveCat r) { return cats.save(id(jwt), r); }
    @GetMapping("/{catId}") public CatDtos.CatView get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID catId) { return cats.byId(id(jwt), catId); }
    @GetMapping("/{catId}/status") public CatDtos.CatStatus status(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID catId) { return cats.status(id(jwt), catId); }
}
