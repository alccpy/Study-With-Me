package com.studyhaven.mail;

import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Development stand-in: writes the email, including its one-time link, to the server log instead of sending it.
 * Anyone who can read the logs can use these links, so a real provider must replace this before launch.
 */
@Component
@ConditionalOnProperty(name = "app.mail.mode", havingValue = "log", matchIfMissing = true)
public class LoggingEmailSender implements EmailSender {
    private static final Logger log = LoggerFactory.getLogger(LoggingEmailSender.class);

    @PostConstruct
    void warn() { log.warn("Email mode is 'log': account emails are written to this log and not delivered. Configure a real provider before launch."); }

    @Override public void sendVerification(String toEmail, String link) { log.info("[email] To: {} | Verify your Study Haven email: {}", toEmail, link); }
    @Override public void sendPasswordReset(String toEmail, String link) { log.info("[email] To: {} | Reset your Study Haven password: {}", toEmail, link); }
}
