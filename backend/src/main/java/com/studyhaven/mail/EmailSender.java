package com.studyhaven.mail;

/** Sends account emails. Swap the implementation to plug in a real provider. */
public interface EmailSender {
    void sendVerification(String toEmail, String link);
    void sendPasswordReset(String toEmail, String link);
}
