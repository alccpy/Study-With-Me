# Application Flow Documentation

*Navigation model, primary journeys and system workflows.*

| **Document control** | **Details** |
| --- | --- |
| Version | 1.0 (PRD aligned to product baseline v1.2) |
| Product | Study Haven |
| Status | Proposed — pre-development |
| Primary platform | Desktop web browser |

## 1. Main Navigation

| **Section** | **Primary destinations** |
| --- | --- |
| Home | Dashboard, recent activity, daily quests, quick entry to room |
| Study Room | Personal room, public rooms, private rooms, room customization |
| Productivity | Pomodoro, countdown, stopwatch, task manager |
| Typing Arena | Time, word, accuracy, sentence, paragraph and programming practice |
| Sound Studio | Ambient mixer, presets and music player |
| Friends | Friend list, requests, invitations and multiplayer sessions |
| Rewards | Daily quests, XP, coins, achievements and streaks |
| Customization | Furniture shop, inventory, room editor and pet options |
| Profile | Account information, study statistics, typing records and settings |

## 2. Registration and Login Flow

17. User opens Study Haven.

18. Application displays login, registration and password recovery options.

19. User submits registration details.

20. Backend validates email, username, password policy and duplicates.

21. Backend creates account, profile, settings and default room configuration.

22. User authenticates and enters the home dashboard.

| **Recovery  **If validation or authentication fails, display a clear error without exposing sensitive account information. |
| --- |

## 3. Main Application Flow

| **Starting point** | **User action** | **System response** |
| --- | --- | --- |
| Home | Open Study Room | Load saved room, cat state and assets; render environment. |
| Home | Open Productivity | Display timer tools and task manager. |
| Home | Open Typing Arena | Display game modes and user records. |
| Home | Open Sound Studio | Display sound sources, volume controls and presets. |
| Home | Open Friends | Display friend list, requests and invitations. |
| Home | Open Daily Quests | Retrieve quests and current progress. |
| Home | Open Customization | Display furniture catalogue and inventory. |

## 4. Study Room Flow

23. User enters the room.

24. Client retrieves saved room configuration and current cat state.

25. Assets load and the 3D environment renders.

26. User moves the character using supported controls.

27. Proximity or interaction input displays an object prompt.

28. User selects an action; the client performs the animation and calls backend if persistence or shared state changes.

29. User saves room changes; backend validates ownership and stores configuration.

## 5. Cat Behaviour Flow

| **Condition** | **Expected behaviour** |
| --- | --- |
| Hunger below threshold | Find a valid food bowl, navigate to it and eat if food is available. |
| Thirst below threshold | Find water bowl, navigate to it and drink. |
| Energy below threshold | Find an available resting place and sleep. |
| Playfulness low | Select a nearby toy or seek player attention. |
| No urgent need | Select an idle behaviour such as sitting, grooming or observing. |

### 5.1 Player-Cat Interactions

30. Player approaches cat and sees an interaction prompt.

31. Player selects pet, feed, water or play.

32. Client requests or begins the interaction.

33. Backend validates ownership, room membership and interaction rules when shared state is affected.

34. Cat plays the appropriate animation and sound.

35. Relevant needs and interaction history update.

36. Cat returns to autonomous behaviour.

### 5.2 Cat Wand Flow

37. Player activates wand.

38. Player moves the wand target.

39. Cat detects the target within interaction range.

40. Cat approaches and plays chase/pounce animations.

41. Play session ends and cat state updates.

## 6. Productivity Flow

42. User selects Pomodoro, countdown or stopwatch.

43. User configures duration and options.

44. Timer starts and displays progress.

45. User may pause, resume or reset where allowed. A stopwatch can also be ended, which records it as completed.

46. Timer completion triggers notification.

47. Completed focus sessions are recorded and eligible quest progress is updated.

## 7. Typing Arena Flow

48. User selects mode, difficulty and duration.

49. System loads a passage.

50. Challenge begins on the first valid input or explicit start action, according to mode.

51. Typing engine compares input with target text and updates live statistics.

52. Challenge ends when time expires or required text is completed.

53. System calculates final results and submits them.

54. Backend stores the attempt and validates reward eligibility.

55. Results screen displays WPM, accuracy, errors, CPM and personal-best comparison.

## 8. Multiplayer Room Flow

56. User creates a public/private room or enters an invitation code.

57. Backend validates access and creates or retrieves room membership.

58. WebSocket connection joins the authorized room channel.

59. Server sends current room state and participant list.

60. Clients exchange permitted movement and interaction events.

61. Shared timers and tasks update through server-authoritative events.

62. On disconnect, client reconnects and retrieves current authoritative state.

## 9. Daily Quest and Reward Flow

63. User opens daily quests.

64. Backend returns quests assigned for the current server-defined day.

65. User performs an eligible action.

66. Backend validates the event and updates progress.

67. When target is reached, quest is marked completed.

68. Reward transaction is recorded atomically and displayed to user.

## 10. Error and Recovery Flows

- Network interruption: show connection state, reconnect with backoff and resynchronize authoritative state.

- Failed purchase: do not deduct currency; return a clear error and preserve inventory.

- Failed save: notify user, retry safely and avoid duplicate submissions.

- Timer interruption: calculate remaining time from timestamps and restore state.

- Invalid room invitation: show expiry, capacity or permission explanation.
