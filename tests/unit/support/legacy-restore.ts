import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { BackupManifest } from '../../../src/main/library-backup-files'

// Recreate the SQL layout shared by the v1.4.0 and v1.5.0 tags in disposable test profiles.
export function useLegacyLibrarySchema(db: DatabaseSync): void {
  db.exec(`
    ALTER TABLE book_session_history DROP COLUMN branch_json;
    ALTER TABLE insights DROP COLUMN branch_json;
    ALTER TABLE insights DROP COLUMN prefix_json;
    ALTER TABLE workbenches DROP COLUMN branch_json;
    ALTER TABLE workbenches DROP COLUMN prefix_json;
    DROP TABLE translation_terms;
    DROP TABLE translation_rows;
    DROP TABLE translation_last_range;
    DELETE FROM schema_migrations WHERE version > 23;
  `)
}

// Convert a staged, still unopened test restore. Recompute its digest so schema checks
// are exercised independently of file corruption checks.
export async function makeLegacyRestore(directory: string, alter?: (db: DatabaseSync) => void): Promise<void> {
  const file = join(directory, 'reader.sqlite3')
  const db = new DatabaseSync(file, { allowExtension: false })
  try {
    useLegacyLibrarySchema(db)
    alter?.(db)
  } finally { db.close() }
  const path = join(directory, 'manifest.json')
  const manifest = JSON.parse(await readFile(path, 'utf8')) as BackupManifest
  const bytes = await readFile(file)
  const entry = manifest.files.find((item) => item.path === 'reader.sqlite3')!
  manifest.summary.bytes += bytes.length - entry.bytes
  manifest.summary.appVersion = '1.5.0'
  manifest.schemaVersion = 23
  entry.bytes = bytes.length
  entry.sha256 = createHash('sha256').update(bytes).digest('hex')
  await writeFile(path, JSON.stringify(manifest))
}
