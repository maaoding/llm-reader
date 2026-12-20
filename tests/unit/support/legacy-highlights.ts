import type { AppDatabase } from '../../../src/main/database'

export function removeHighlightMetadataSchema(database: AppDatabase): void {
  // Rewind all later columns as well, before replaying migrations against this fixture.
  database.connection.exec(`ALTER TABLE book_session_history DROP COLUMN branch_json;
    ALTER TABLE insights DROP COLUMN branch_json;
    ALTER TABLE insights DROP COLUMN prefix_json;
    ALTER TABLE workbenches DROP COLUMN branch_json;
    ALTER TABLE workbenches DROP COLUMN prefix_json;`)
  database.connection.exec('ALTER TABLE highlights DROP COLUMN tags_json; ALTER TABLE highlights DROP COLUMN note;')
}
