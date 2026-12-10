package com.studyhaven.task;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

/** Personal tasks only: shared room tasks (scope 'room') share the table but are handled by the room task service. */
public interface TaskRepository extends JpaRepository<Task, UUID> {
    @Query("select t from Task t where t.userId = ?1 and t.scope = 'personal' order by t.createdAt desc")
    List<Task> findByUserIdOrderByCreatedAtDesc(UUID userId);
    @Query("select t from Task t where t.id = ?1 and t.userId = ?2 and t.scope = 'personal'")
    Optional<Task> findByIdAndUserId(UUID id, UUID userId);
    @Query("select count(t) from Task t where t.userId = ?1 and t.scope = 'personal'")
    long countByUserId(UUID userId);
    boolean existsById(UUID id);
}
