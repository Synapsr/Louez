/**
 * The repo's migrations, for a test that migrates a database to a point of its
 * history: `createTestDatabase(suite, { migrationsFolder: await migrationsUpTo(tag) })`
 * leaves every later migration pending. Remove the copy in `after`.
 */
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The repo's migrations folder. */
export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../migrations", import.meta.url));

/** A copy of the repo's migrations, its journal cut after `lastTag`. */
export async function migrationsUpTo(lastTag: string): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), "louez-migrations-"));
  await cp(MIGRATIONS_FOLDER, folder, { recursive: true });
  const journalPath = path.join(folder, "meta", "_journal.json");
  const journal: { entries: Array<{ tag: string }> } = JSON.parse(
    await readFile(journalPath, "utf8"),
  );
  const last = journal.entries.findIndex((entry) => entry.tag === lastTag);
  if (last < 0) {
    await rm(folder, { recursive: true, force: true });
    throw new Error(`${lastTag} is not in the journal`);
  }
  await writeFile(
    journalPath,
    JSON.stringify({ ...journal, entries: journal.entries.slice(0, last + 1) }),
  );
  return folder;
}
