-- Room themes (Phase 12a): study (the original room), library, cafe, rooftop.
-- A person picks the look of their personal room; the host picks the look of a shared room when creating it.
-- Every theme has its own furniture layout, so room_furniture records which theme a personal placement belongs to.
ALTER TABLE user_profiles ADD COLUMN room_theme VARCHAR(20) NOT NULL DEFAULT 'study';
ALTER TABLE user_profiles ADD CONSTRAINT user_profiles_room_theme_check CHECK (room_theme IN ('study', 'library', 'cafe', 'rooftop'));
ALTER TABLE study_rooms ADD COLUMN room_theme VARCHAR(20) NOT NULL DEFAULT 'study';
ALTER TABLE study_rooms ADD CONSTRAINT study_rooms_room_theme_check CHECK (room_theme IN ('study', 'library', 'cafe', 'rooftop'));
ALTER TABLE room_furniture ADD COLUMN theme VARCHAR(20) NOT NULL DEFAULT 'study';
