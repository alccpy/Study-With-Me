package com.studyhaven.study;

import static com.studyhaven.user.UserController.id;

import jakarta.validation.Valid;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/study-sessions")
public class StudySessionController {
    private final StudySessionService service;
    public StudySessionController(StudySessionService service) { this.service = service; }

    /** 201 for a new record, 200 when the same record had already been saved. */
    @PostMapping
    public ResponseEntity<StudyDtos.SessionView> record(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody StudyDtos.RecordSession r) {
        StudyDtos.SaveResult res = service.record(id(jwt), r);
        return ResponseEntity.status(res.created() ? HttpStatus.CREATED : HttpStatus.OK).body(res.session());
    }

    @GetMapping("/history")
    public List<StudyDtos.SessionView> history(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue = "100") int limit, @RequestParam(required = false) Instant before) {
        return service.history(id(jwt), limit, before);
    }
}
