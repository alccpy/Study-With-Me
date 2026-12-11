package com.studyhaven.social;

import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class SocialDtos {
    private SocialDtos() {}

    /** What any signed-in user may see about another user. */
    public record Person(UUID id, String username, String displayName, String avatarId, int level, int studyStreak) {}

    public record FriendRequestBody(@NotBlank @Size(max = 40) String username) {}
    public record Decision(@NotNull @Pattern(regexp = "accept|decline") String action) {}
    public record Friend(Person person, Instant since) {}
    public record Request(UUID requestId, Person person, Instant createdAt) {}
    public record FriendList(List<Friend> friends, List<Request> incoming, List<Request> outgoing) {}
    public record RequestResult(String status, Person person) {}

    public record CreateRoom(@NotBlank @Size(max = 40) String name, @NotNull @Pattern(regexp = "public|private") String type, @Min(2) @Max(8) Integer maximumMembers, @Pattern(regexp = "study|library|cafe|rooftop") String theme) {}
    public record JoinBody(@Size(max = 12) String code) {}
    public record CodeBody(@NotBlank @Size(max = 12) String code) {}
    public record Member(Person person, String role, Instant joinedAt) {}
    /** code and members are only filled in for members of the room. */
    public record RoomView(UUID id, String name, String type, String status, int maximumMembers, int memberCount, boolean member, boolean host, String code, List<Member> members, String theme) {}

    public record InviteBody(@NotBlank @Size(max = 40) String username) {}
    public record InvitationView(UUID id, UUID roomId, String roomName, Person from, Instant expiresAt) {}
}
