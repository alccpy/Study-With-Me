package com.studyhaven.auth;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {
    Optional<RefreshToken> findByTokenHash(String hash);
    List<RefreshToken> findByFamilyId(UUID familyId);
    List<RefreshToken> findByUserIdAndRevokedAtIsNull(UUID userId);
    @Modifying @Query("delete from RefreshToken t where t.expiresAt < :cutoff")
    int deleteExpired(Instant cutoff);
}
