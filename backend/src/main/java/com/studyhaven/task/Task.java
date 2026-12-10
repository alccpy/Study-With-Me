package com.studyhaven.task;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

@Entity @Table(name = "tasks")
public class Task {
    @Id private UUID id;
    @Column(name = "user_id", nullable = false, updatable = false) private UUID userId;
    @Column(nullable = false) private String title;
    @Column(nullable = false) private String description = "";
    @Column(nullable = false) private String priority = "medium";
    @Column(nullable = false) private String status = "todo";
    @Column(nullable = false) private String scope = "personal";
    @Column(name = "due_date") private LocalDate dueDate;
    @Column(name = "due_time") private LocalTime dueTime;
    @Column(name = "completed_at") private Instant completedAt;
    @Column(name = "created_at", nullable = false, updatable = false) private Instant createdAt;
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;

    protected Task() {}
    public Task(UUID id, UUID userId, String title) { this.id = id; this.userId = userId; this.title = title; }

    @PrePersist void onCreate() { createdAt = Instant.now(); updatedAt = createdAt; }
    @PreUpdate void onUpdate() { updatedAt = Instant.now(); }

    public UUID getId() { return id; }
    public UUID getUserId() { return userId; }
    public String getTitle() { return title; }
    public void setTitle(String v) { title = v; }
    public String getDescription() { return description; }
    public void setDescription(String v) { description = v; }
    public String getPriority() { return priority; }
    public void setPriority(String v) { priority = v; }
    public String getStatus() { return status; }
    public LocalDate getDueDate() { return dueDate; }
    public void setDueDate(LocalDate v) { dueDate = v; }
    public LocalTime getDueTime() { return dueTime; }
    public void setDueTime(LocalTime v) { dueTime = v; }
    public Instant getCompletedAt() { return completedAt; }
    public Instant getCreatedAt() { return createdAt; }

    /** Keeps status and completed_at consistent (the database enforces the same rule). */
    public void setStatus(String v, Instant now) {
        if ("done".equals(v)) { if (!"done".equals(status)) completedAt = now; }
        else completedAt = null;
        status = v;
    }
}
