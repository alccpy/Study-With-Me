package com.studyhaven.task;

import com.studyhaven.web.ApiException;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TaskService {
    public static final int MAX_TASKS = 500;
    private final TaskRepository repo;
    private final Clock clock;

    private final com.studyhaven.rewards.RewardService rewards;
    public TaskService(TaskRepository repo, Clock clock, com.studyhaven.rewards.RewardService rewards) { this.repo = repo; this.clock = clock; this.rewards = rewards; }

    static TaskDtos.TaskView view(Task t) {
        return new TaskDtos.TaskView(t.getId(), t.getTitle(), t.getDescription(), t.getPriority(), t.getStatus(),
            t.getDueDate() == null ? null : t.getDueDate().toString(), t.getDueTime() == null ? null : t.getDueTime().toString(), t.getCreatedAt(), t.getCompletedAt());
    }

    static LocalDate parseDate(String s) {
        if (s == null || s.isEmpty()) return null;
        try {
            LocalDate d = LocalDate.parse(s);
            if (d.getYear() < 2000 || d.getYear() > 2100) throw new DateTimeException("range");
            return d;
        } catch (DateTimeException e) { throw ApiException.badRequest("dueDate", "Enter a valid date (YYYY-MM-DD)."); }
    }

    /**
     * null means "leave as is"; an empty string clears. A due time needs a due date, and clearing the date clears the time.
     */
    static void applyDue(Task t, String date, String time) {
        if (date != null) { t.setDueDate(parseDate(date)); if (t.getDueDate() == null) t.setDueTime(null); }
        if (time != null) {
            if (time.isEmpty()) t.setDueTime(null);
            else if (t.getDueDate() == null) throw ApiException.badRequest("dueTime", "Choose a due date before setting a time.");
            else t.setDueTime(LocalTime.parse(time));
        }
    }

    private Task owned(UUID userId, UUID id) { return repo.findByIdAndUserId(id, userId).orElseThrow(() -> ApiException.notFound("Task not found.")); }

    @Transactional(readOnly = true)
    public List<TaskDtos.TaskView> list(UUID userId) { return repo.findByUserIdOrderByCreatedAtDesc(userId).stream().map(TaskService::view).toList(); }

    /** Creates a task, or returns the existing one when the same id was already created by this user (a retried request). */
    @Transactional
    public TaskDtos.CreateResult create(UUID userId, TaskDtos.CreateTask r) {
        UUID id = r.id() == null ? UUID.randomUUID() : r.id();
        if (r.id() != null) {
            var mine = repo.findByIdAndUserId(id, userId);
            if (mine.isPresent()) return new TaskDtos.CreateResult(view(mine.get()), false);
            if (repo.existsById(id)) throw ApiException.conflict("ID_TAKEN", "That id is already in use.");
        }
        String title = r.title().trim();
        if (title.isEmpty()) throw ApiException.badRequest("title", "Give the task a title.");
        if (repo.countByUserId(userId) >= MAX_TASKS) throw ApiException.conflict("TASK_LIMIT", "You have reached the limit of " + MAX_TASKS + " tasks.");
        Task t = new Task(id, userId, title);
        if (r.description() != null) t.setDescription(r.description().trim());
        if (r.priority() != null) t.setPriority(r.priority());
        if (r.status() != null) t.setStatus(r.status(), clock.instant());
        applyDue(t, r.dueDate(), r.dueTime());
        return new TaskDtos.CreateResult(view(repo.saveAndFlush(t)), true);
    }

    @Transactional
    public TaskDtos.TaskView update(UUID userId, UUID id, TaskDtos.UpdateTask r) {
        Task t = owned(userId, id);
        if (r.title() != null) {
            String title = r.title().trim();
            if (title.isEmpty()) throw ApiException.badRequest("title", "Give the task a title.");
            t.setTitle(title);
        }
        if (r.description() != null) t.setDescription(r.description().trim());
        if (r.priority() != null) t.setPriority(r.priority());
        boolean wasDone = "done".equals(t.getStatus());
        if (r.status() != null) t.setStatus(r.status(), clock.instant());
        if (r.dueDate() != null || r.dueTime() != null) applyDue(t, r.dueDate(), r.dueTime());
        Task saved = repo.saveAndFlush(t);
        if (!wasDone && "done".equals(saved.getStatus())) rewards.onTaskDone(userId, saved.getId());
        return view(saved);
    }

    @Transactional
    public TaskDtos.TaskView complete(UUID userId, UUID id) {
        Task t = owned(userId, id);
        boolean wasDone = "done".equals(t.getStatus());
        t.setStatus("done", clock.instant());
        Task saved = repo.saveAndFlush(t);
        if (!wasDone) rewards.onTaskDone(userId, saved.getId());
        return view(saved);
    }

    @Transactional
    public void delete(UUID userId, UUID id) { repo.delete(owned(userId, id)); }
}
