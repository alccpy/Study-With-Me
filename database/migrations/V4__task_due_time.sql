-- Tasks may have a due time as well as a due date (a wall-clock time on the due date, in the user's own time zone).
ALTER TABLE tasks ADD COLUMN due_time TIME;
ALTER TABLE tasks ADD CONSTRAINT tasks_due_time_needs_date CHECK (due_time IS NULL OR due_date IS NOT NULL);
