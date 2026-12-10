package com.studyhaven.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * A safety net under the specific limits (login, chat, pets...): no one signed-in user, and no one address calling without
 * a login, can send an unreasonable number of API requests a minute. Health checks are not counted.
 * In memory, so it protects one server instance (see SlidingWindowLimiter).
 */
public class ApiRateLimitFilter extends OncePerRequestFilter {
    private final SlidingWindowLimiter perUser, perAddress;

    public ApiRateLimitFilter(Clock clock, int userPerMinute, int addressPerMinute) {
        this.perUser = new SlidingWindowLimiter(userPerMinute, Duration.ofMinutes(1), clock);
        this.perAddress = new SlidingWindowLimiter(addressPerMinute, Duration.ofMinutes(1), clock);
    }

    @Override protected boolean shouldNotFilter(HttpServletRequest req) {
        String p = req.getRequestURI();
        return !p.startsWith("/api/") || p.equals("/api/v1/health") || req.getMethod().equals("OPTIONS");
    }

    @Override protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain) throws ServletException, IOException {
        Authentication a = SecurityContextHolder.getContext().getAuthentication();
        boolean user = a instanceof JwtAuthenticationToken && a.isAuthenticated();
        SlidingWindowLimiter limiter = user ? perUser : perAddress;
        String key = user ? a.getName() : req.getRemoteAddr();
        synchronized (limiter) {                       // check and count together, so a burst cannot slip past the limit
            if (limiter.blocked(key)) {
                res.setStatus(429);
                res.setHeader("Retry-After", String.valueOf(limiter.retryAfterSeconds(key)));
                res.setContentType("application/json");
                res.getWriter().write("{\"status\":429,\"code\":\"RATE_LIMITED\",\"message\":\"Too many requests. Slow down and try again in a moment.\",\"fields\":[]}");
                return;
            }
            limiter.record(key);
        }
        chain.doFilter(req, res);
    }
}
