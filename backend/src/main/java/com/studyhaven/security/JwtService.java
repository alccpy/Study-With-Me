package com.studyhaven.security;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;

/** Issues the short-lived access tokens. They carry only the user id; everything else is looked up per request. */
@Service
public class JwtService {
    public static final String ISSUER = "study-haven";
    private final JwtEncoder encoder;
    private final Clock clock;
    private final Duration lifetime;

    public JwtService(JwtEncoder encoder, Clock clock, @org.springframework.beans.factory.annotation.Value("${app.jwt.access-minutes:15}") long minutes) {
        this.encoder = encoder; this.clock = clock; this.lifetime = Duration.ofMinutes(minutes);
    }

    public long lifetimeSeconds() { return lifetime.toSeconds(); }

    public String issue(UUID userId) {
        Instant now = clock.instant();
        JwtClaimsSet claims = JwtClaimsSet.builder().issuer(ISSUER).subject(userId.toString()).issuedAt(now).expiresAt(now.plus(lifetime)).id(UUID.randomUUID().toString()).build();
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
    }
}
