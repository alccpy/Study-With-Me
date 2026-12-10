package com.studyhaven.roomtools;

import com.studyhaven.social.SocialDtos;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.UUID;

public final class RoomToolsDtos {
    private RoomToolsDtos() {}

    public record TimerStart(@Min(1) @Max(600) int focusMin, @Min(1) @Max(600) int shortMin, @Min(1) @Max(600) int longMin,
                             @Min(1) @Max(99) int sessions, @Min(1) @Max(99) int shortEvery, @Min(1) @Max(99) int longEvery) {}

    public record CreateTask(UUID id, @NotBlank @Size(max = 120) String title, @Size(max = 1000) String description,
                             @Pattern(regexp = "low|medium|high|urgent") String priority, UUID assignedTo) {}
    /** assignedTo: omit to leave as is; send the nil UUID to clear the assignment. */
    public record UpdateTask(@Size(max = 120) String title, @Size(max = 1000) String description, @Pattern(regexp = "low|medium|high|urgent") String priority,
                             @Pattern(regexp = "todo|in_progress|done") String status, UUID assignedTo) {}
    public record TaskView(UUID id, UUID roomId, String title, String description, String priority, String status, SocialDtos.Person createdBy, SocialDtos.Person assignedTo, Instant createdAt, Instant completedAt) {}

    public record SendMessage(@NotNull @Size(max = 500) String message) {}
    public record MessageView(UUID id, UUID roomId, SocialDtos.Person sender, String message, Instant createdAt) {}
}
