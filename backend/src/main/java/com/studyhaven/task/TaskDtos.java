package com.studyhaven.task;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

public final class TaskDtos {
    private TaskDtos() {}
    static final String PRIORITY = "low|medium|high|urgent";
    static final String STATUS = "todo|in_progress|done";
    static final String DATE_OR_EMPTY = "|\\d{4}-\\d{2}-\\d{2}";
    static final String TIME_OR_EMPTY = "|([01]\\d|2[0-3]):[0-5]\\d";

    public record TaskView(UUID id, String title, String description, String priority, String status, String dueDate, String dueTime, Instant createdAt, Instant completedAt) {}
    /** id and status are optional: the browser picks the id so edits can be queued before the server answers, and so re-sending is harmless. */
    public record CreateTask(UUID id, @NotBlank @Size(max = 120) String title, @Size(max = 1000) String description,
                             @Pattern(regexp = PRIORITY) String priority, @Pattern(regexp = STATUS) String status, @Pattern(regexp = DATE_OR_EMPTY) String dueDate,
                             @Pattern(regexp = TIME_OR_EMPTY) String dueTime) {}
    public record CreateResult(TaskView task, boolean created) {}
    /** Absent fields are left alone; an empty dueDate clears the date. */
    public record UpdateTask(@Size(min = 1, max = 120) String title, @Size(max = 1000) String description,
                             @Pattern(regexp = PRIORITY) String priority, @Pattern(regexp = STATUS) String status,
                             @Pattern(regexp = DATE_OR_EMPTY) String dueDate, @Pattern(regexp = TIME_OR_EMPTY) String dueTime) {}
}
