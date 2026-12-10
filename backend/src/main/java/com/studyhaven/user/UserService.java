package com.studyhaven.user;

import com.studyhaven.auth.AuthService;
import com.studyhaven.web.ApiException;
import java.time.DateTimeException;
import java.time.ZoneId;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UserService {
    private final AccountRepository accounts;
    private final ProfileRepository profiles;
    private final SettingsRepository settings;

    public UserService(AccountRepository accounts, ProfileRepository profiles, SettingsRepository settings) {
        this.accounts = accounts; this.profiles = profiles; this.settings = settings;
    }

    private UserAccount account(UUID id) { return accounts.findById(id).filter(UserAccount::isActive).orElseThrow(() -> ApiException.unauthorized("Please sign in again.")); }
    private UserProfile profile(UUID id) { return profiles.findById(id).orElseThrow(() -> ApiException.notFound("Profile not found.")); }

    private UserDtos.Me me(UserAccount a, UserProfile p) {
        return new UserDtos.Me(a.getId(), a.getEmail(), a.isEmailVerified(), p.getUsername(), p.getDisplayName(), p.getAvatarId(), p.getLevel(), p.getXp(), p.getCoins(), p.getStudyStreak(), p.getTotalStudySeconds());
    }

    @Transactional(readOnly = true)
    public UserDtos.Me me(UUID id) { return me(account(id), profile(id)); }

    @Transactional
    public UserDtos.Me update(UUID id, UserDtos.UpdateMe req) {
        UserAccount a = account(id);
        UserProfile p = profile(id);
        if (req.username() != null) {
            String u = req.username().trim();
            if (!AuthService.USERNAME.matcher(u).matches()) throw ApiException.badRequest("username", "Use 3-20 letters, numbers or underscores.");
            if (profiles.existsByUsernameIgnoreCaseAndUserIdNot(u, id)) throw ApiException.conflict("USERNAME_TAKEN", "This username is taken.");
            p.setUsername(u);
        }
        if (req.displayName() != null) {
            String d = req.displayName().trim();
            if (d.isEmpty()) throw ApiException.badRequest("displayName", "Display name cannot be empty.");
            p.setDisplayName(d);
        }
        if (req.avatarId() != null) p.setAvatarId(req.avatarId().isEmpty() ? null : req.avatarId());
        try { profiles.flush(); } catch (org.springframework.dao.DataIntegrityViolationException e) { throw ApiException.conflict("USERNAME_TAKEN", "This username is taken."); }
        return me(a, p);
    }

    @Transactional(readOnly = true)
    public UserDtos.PublicProfile publicProfile(UUID id) {
        UserAccount a = accounts.findById(id).filter(UserAccount::isActive).orElseThrow(() -> ApiException.notFound("Profile not found."));
        UserProfile p = profile(a.getId());
        return new UserDtos.PublicProfile(a.getId(), p.getUsername(), p.getDisplayName(), p.getAvatarId(), p.getLevel(), p.getStudyStreak());
    }

    private UserSettings settingsOf(UUID id) { return settings.findById(id).orElseGet(() -> settings.save(new UserSettings(id))); }

    private UserDtos.SettingsView view(UserSettings s) {
        return new UserDtos.SettingsView(s.getTheme(), s.getMasterVolume(), s.getMusicVolume(), s.getSoundVolume(), s.getTimerFocusMin(), s.getTimerShortMin(), s.getTimerLongMin(),
            s.getTimerSessions(), s.getTimerShortEvery(), s.getTimerLongEvery(), s.isReducedMotion(), s.getTimezone());
    }

    @Transactional
    public UserDtos.SettingsView settings(UUID id) { account(id); return view(settingsOf(id)); }

    @Transactional
    public UserDtos.SettingsView updateSettings(UUID id, UserDtos.UpdateSettings r) {
        account(id);
        UserSettings s = settingsOf(id);
        if (r.theme() != null) s.setTheme(r.theme());
        if (r.masterVolume() != null) s.setMasterVolume(r.masterVolume());
        if (r.musicVolume() != null) s.setMusicVolume(r.musicVolume());
        if (r.soundVolume() != null) s.setSoundVolume(r.soundVolume());
        if (r.timerFocusMin() != null) s.setTimerFocusMin(r.timerFocusMin());
        if (r.timerShortMin() != null) s.setTimerShortMin(r.timerShortMin());
        if (r.timerLongMin() != null) s.setTimerLongMin(r.timerLongMin());
        if (r.timerSessions() != null) s.setTimerSessions(r.timerSessions());
        if (r.timerShortEvery() != null) s.setTimerShortEvery(r.timerShortEvery());
        if (r.timerLongEvery() != null) s.setTimerLongEvery(r.timerLongEvery());
        if (r.reducedMotion() != null) s.setReducedMotion(r.reducedMotion());
        if (r.timezone() != null) {
            try { ZoneId.of(r.timezone()); } catch (DateTimeException e) { throw ApiException.badRequest("timezone", "Unknown time zone."); }
            s.setTimezone(r.timezone());
        }
        return view(s);
    }
}
