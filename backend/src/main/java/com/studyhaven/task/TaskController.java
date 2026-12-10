package com.studyhaven.task;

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
@RequestMapping("/api/v1/tasks")
public class TaskController {
    private final TaskService tasks;
    public TaskController(TaskService tasks) { this.tasks = tasks; }

    @GetMapping public List<TaskDtos.TaskView> list(@AuthenticationPrincipal Jwt jwt) { return tasks.list(id(jwt)); }

    @PostMapping public ResponseEntity<TaskDtos.TaskView> create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody TaskDtos.CreateTask r) {
        TaskDtos.CreateResult res = tasks.create(id(jwt), r);
        return ResponseEntity.status(res.created() ? HttpStatus.CREATED : HttpStatus.OK).body(res.task());
    }
    @PatchMapping("/{taskId}") public TaskDtos.TaskView update(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID taskId, @Valid @RequestBody TaskDtos.UpdateTask r) { return tasks.update(id(jwt), taskId, r); }
    @PostMapping("/{taskId}/complete") public TaskDtos.TaskView complete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID taskId) { return tasks.complete(id(jwt), taskId); }
    @DeleteMapping("/{taskId}") public ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID taskId) { tasks.delete(id(jwt), taskId); return ResponseEntity.noContent().build(); }
}
