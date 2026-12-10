package com.studyhaven.typing;

import static com.studyhaven.user.UserController.id;

import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/typing")
public class TypingController {
    private final TypingService service;
    public TypingController(TypingService service) { this.service = service; }

    /** 201 for a new result, 200 when the same clientAttemptId was already saved. */
    @PostMapping("/attempts")
    public ResponseEntity<TypingDtos.AttemptView> submit(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody TypingDtos.SubmitAttempt r) {
        TypingDtos.SaveResult res = service.submit(id(jwt), r);
        return ResponseEntity.status(res.created() ? HttpStatus.CREATED : HttpStatus.OK).body(res.attempt());
    }
    @GetMapping("/history") public List<TypingDtos.AttemptView> history(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue = "200") int limit) { return service.history(id(jwt), limit); }
    @GetMapping("/statistics") public List<TypingDtos.CategoryStats> statistics(@AuthenticationPrincipal Jwt jwt) { return service.statistics(id(jwt)); }
}
