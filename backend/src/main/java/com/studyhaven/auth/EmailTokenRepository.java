package com.studyhaven.auth;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface EmailTokenRepository extends JpaRepository<EmailToken, UUID> {
    Optional<EmailToken> findByTokenHashAndPurpose(String hash, String purpose);
    @Modifying @Query("delete from EmailToken t where t.expiresAt < :cutoff")
    int deleteExpired(Instant cutoff);
}
