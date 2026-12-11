package com.studyhaven.user;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ProfileRepository extends JpaRepository<UserProfile, UUID> {
    boolean existsByUsernameIgnoreCase(String username);
    java.util.Optional<UserProfile> findByUsernameIgnoreCase(String username);
    boolean existsByUsernameIgnoreCaseAndUserIdNot(String username, UUID userId);
}
