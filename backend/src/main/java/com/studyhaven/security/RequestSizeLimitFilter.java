package com.studyhaven.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** No request to this API needs a big body, so anything over the limit is refused before it is read (declared size) or while it is read (chunked). */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestSizeLimitFilter extends OncePerRequestFilter {
    private final long max;
    public RequestSizeLimitFilter(@Value("${app.max-request-bytes:65536}") long max) { this.max = max; }

    @Override protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain) throws ServletException, IOException {
        if (req.getContentLengthLong() > max) {
            res.setStatus(413);
            res.setContentType("application/json");
            res.getWriter().write("{\"status\":413,\"code\":\"TOO_LARGE\",\"message\":\"That request is too large.\",\"fields\":[]}");
            return;
        }
        chain.doFilter(new HttpServletRequestWrapper(req) {
            @Override public ServletInputStream getInputStream() throws IOException {
                ServletInputStream in = super.getInputStream();
                return new ServletInputStream() {
                    long seen;
                    @Override public int read() throws IOException { int b = in.read(); if (b >= 0 && ++seen > max) throw new IOException("Request body too large"); return b; }
                    @Override public int read(byte[] buf, int off, int len) throws IOException { int n = in.read(buf, off, len); if (n > 0 && (seen += n) > max) throw new IOException("Request body too large"); return n; }
                    @Override public boolean isFinished() { return in.isFinished(); }
                    @Override public boolean isReady() { return in.isReady(); }
                    @Override public void setReadListener(ReadListener l) { in.setReadListener(l); }
                };
            }
        }, res);
    }
}
