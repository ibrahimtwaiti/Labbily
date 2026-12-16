ALTER TABLE channel_bindings ADD COLUMN transfer_stage TEXT NOT NULL DEFAULT 'source'
    CHECK(transfer_stage IN ('source','paused','mock_meta','restoring'));
INSERT INTO schema_migrations(version,applied_at) VALUES(44,CURRENT_TIMESTAMP);
