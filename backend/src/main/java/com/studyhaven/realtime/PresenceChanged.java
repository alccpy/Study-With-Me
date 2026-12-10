package com.studyhaven.realtime;

import java.util.UUID;

/** Published when someone starts or stops being in a live room (connected, or removed by leaving). */
public record PresenceChanged(UUID roomId, UUID userId, boolean present) {}
