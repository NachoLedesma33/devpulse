-- Migration: Add matched_rule column to entities table
-- F9-02: Rules classification persistence

ALTER TABLE entities ADD COLUMN matched_rule text REFERENCES rules(id);
