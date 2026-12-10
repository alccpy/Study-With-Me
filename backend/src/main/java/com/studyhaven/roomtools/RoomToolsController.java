package com.studyhaven.roomtools;

import static com.studyhaven.user.UserController.id;

import com.studyhaven.timer.PomodoroClock;
import com.studyhaven.timer.SharedTimerService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** Everything a room's members share: the timer, the tasks and the chat. Not in the original API list; approved in Phase 9c. */
@RestController
@RequestMapping("/api/v1/rooms/{roomId}")
public class RoomToolsController {
    private final SharedTimerService timer;
    private final RoomTaskService tasks;
    private final ChatService chat;
    public RoomToolsController(SharedTimerService timer, RoomTaskService tasks, ChatService chat) { this.timer = timer; this.tasks = tasks; this.chat = chat; }

    // ---- shared timer ----
    @GetMapping("/timer") public SharedTimerService.View timer(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId) { return timer.get(roomId, id(jwt)); }
    @PostMapping("/timer/start")
    public SharedTimerService.View start(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId, @Valid @RequestBody RoomToolsDtos.TimerStart b) {
        return timer.start(roomId, id(jwt), new PomodoroClock.Config(b.focusMin(), b.shortMin(), b.longMin(), b.sessions(), b.shortEvery(), b.longEvery()));
    }
    @PostMapping("/timer/pause") public SharedTimerService.View pause(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId) { return timer.pause(roomId, id(jwt)); }
    @PostMapping("/timer/resume") public SharedTimerService.View resume(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId) { return timer.resume(roomId, id(jwt)); }
    @PostMapping("/timer/reset") public SharedTimerService.View reset(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId) { return timer.reset(roomId, id(jwt)); }

    // ---- shared tasks ----
    @GetMapping("/tasks") public List<RoomToolsDtos.TaskView> tasks(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId) { return tasks.list(roomId, id(jwt)); }
    @PostMapping("/tasks")
    public ResponseEntity<RoomToolsDtos.TaskView> createTask(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId, @Valid @RequestBody RoomToolsDtos.CreateTask b) {
        return ResponseEntity.status(HttpStatus.CREATED).body(tasks.create(roomId, id(jwt), b));
    }
    @PatchMapping("/tasks/{taskId}")
    public RoomToolsDtos.TaskView updateTask(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId, @PathVariable UUID taskId, @Valid @RequestBody RoomToolsDtos.UpdateTask b) { return tasks.update(roomId, id(jwt), taskId, b); }
    @PostMapping("/tasks/{taskId}/complete")
    public RoomToolsDtos.TaskView completeTask(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId, @PathVariable UUID taskId) { return tasks.complete(roomId, id(jwt), taskId); }
    @DeleteMapping("/tasks/{taskId}")
    public ResponseEntity<Void> deleteTask(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId, @PathVariable UUID taskId) { tasks.delete(roomId, id(jwt), taskId); return ResponseEntity.noContent().build(); }

    // ---- chat ----
    @GetMapping("/messages") public List<RoomToolsDtos.MessageView> messages(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId) { return chat.recent(roomId, id(jwt)); }
    @PostMapping("/messages")
    public ResponseEntity<RoomToolsDtos.MessageView> send(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId, @Valid @RequestBody RoomToolsDtos.SendMessage b) {
        return ResponseEntity.status(HttpStatus.CREATED).body(chat.send(roomId, id(jwt), b.message()));
    }
    @DeleteMapping("/messages/{messageId}")
    public ResponseEntity<Void> deleteMessage(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID roomId, @PathVariable UUID messageId) { chat.delete(roomId, id(jwt), messageId); return ResponseEntity.noContent().build(); }
}
