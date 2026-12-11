# Design Brief Documentation

*Visual identity, interaction principles and interface direction.*

| **Document control** | **Details** |
| --- | --- |
| Version | 1.0 (PRD aligned to product baseline v1.2) |
| Product | Study Haven |
| Status | Proposed — pre-development |
| Primary platform | Desktop web browser |

## 1. Design Vision

Study Haven should feel like entering a peaceful personal space to study, relax, socialize and spend time with a virtual pet. The product combines cozy simulation aesthetics with the clarity of a modern productivity application.

## 2. Design Keywords

- Cozy; warm; peaceful; immersive; friendly; natural; playful; minimal; relaxing.

## 3. Visual Identity and Colour Palette

| **Token** | **Hex** | **Suggested use** |
| --- | --- | --- |
| Warm Cream | #F5EFE6 | Main light background |
| Soft Beige | #E8DCCB | Secondary surfaces |
| Walnut Brown | #72543E | Primary accent |
| Dark Cocoa | #392B25 | Primary text |
| Sage Green | #A9B9A0 | Positive states and calm accents |
| Dusty Blue | #9EAFBE | Secondary accent |
| Soft Peach | #E9B9A4 | Highlights and gentle emphasis |

### 3.1 Dark Mode

| **Token** | **Hex** |
| --- | --- |
| Background | #1E1D1C |
| Surface | #292725 |
| Secondary surface | #36312D |
| Text | #F4EEE7 |
| Accent | #C7A889 |
| Positive | #A9B9A0 |

## 4. Typography

Suggested font families: Inter, Nunito Sans or Poppins. Use a clear hierarchy: large semibold page headings, medium section headings, regular body text, muted supporting text and tabular numerals for timers and statistics.

## 5. Application Layout

- Use a main navigation sidebar and central content area.

- The 3D study room should occupy most of the viewport.

- Keep profile, friends and settings accessible in a top bar.

- Use minimized or floating timer and sound panels that do not obscure the room.

- Allow secondary panels to collapse and restore.

## 6. 3D Environment

- Initial environment: cozy modern bedroom or personal study room.

- Objects: wooden floor, desk, chair, computer, monitor, bookshelf, plants, lamp, window, curtains, cat tree, food and water bowls.

- Lighting moods: morning sunlight, afternoon, warm evening, night lamp, rainy weather and snowy weather.

- Effects: rain and snow outside, subtle curtain movement, thunder lighting, fireplace glow and window condensation.

- Optimize particles, shadows, materials and draw calls for browser performance.

## 7. Character and Cat Design

Use friendly, stylized 3D characters with clear silhouettes and readable animations. The first cat may be an orange tabby with expressive eyes and natural proportions.

- Player: idle, walk, sit, interaction, squat (petting) and bend-over (filling bowls) animations.

- Cat: idle breathing, walk, run, sit, lie down, sleep, eat, drink, groom, stretch, scratch, jump, purr, react to petting and play with wand.

- Interaction prompts should appear near the cat without dominating the room.

- Cat needs information should be optional and compact.

## 8. Audio Experience

- Design Sound Studio as a compact sound mixer.

- Each source has a name, icon, volume slider and mute/play control.

- Rain intensity has clear named levels from off to downpour.

- Music player shows track/source information where permitted. The built-in Lofi player can be minimized; YouTube and Spotify open in a pop-up that must stay visible while playing.

- Use smooth transitions and avoid sudden volume changes.

## 9. Productivity and Typing Interfaces

- Timer: prominent remaining time, session type, progress ring/bar, start/pause and reset.

- Tasks: simple checklist cards with title, priority, due date and status.

- Typing Arena: mode, difficulty and duration selectors; readable passage; live WPM and accuracy; progress; keyboard visualization; restart control.

- Typing results: raw/net WPM, accuracy, CPM, errors, correct characters, consistency and personal-best comparison.

## 10. Gamification

- Separate XP and coin indicators.

- Quest cards show description, progress, reward and completion.

- Achievements use collectible badges with clear descriptions.

- Furniture cards show preview, name, price and ownership status.

## 11. Responsive Design and Accessibility

Prioritize desktop resolutions: 1920×1080, 1600×900, 1366×768 and 1280×720. Tablet support should cover non-intensive interfaces where practical. Mobile 3D support is a later consideration.

- Readable contrast and scalable text.

- Keyboard-accessible controls and visible focus indicators.

- Reduced-motion option.

- Adjustable audio volume.

- Do not rely on colour alone to communicate status.

## 12. Design Acceptance Criteria

69. Visual components follow the palette and typography system.

70. Navigation is consistent across modules.

71. 3D room remains the main visual focus.

72. Cat animations and interactions are readable and smooth.

73. Sound mixer is easy to operate.

74. Timer and typing statistics are legible.

75. Layouts work at supported desktop resolutions.
