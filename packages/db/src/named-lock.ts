import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

/**
 * Runs `work` on a connection of `pool` while that connection holds MySQL's named lock
 * `name`: no other connection, of this process or of another one on the same server,
 * runs work under that name meanwhile. `work` gets that connection, and runs every
 * query on it: it takes no second connection from the pool, so locks held for many
 * names at once cannot use the pool up. Answers `{ acquired: false }`, and runs
 * nothing, when the lock stays taken for `timeoutSeconds`. The lock is given back once
 * the work ends, whatever it does; a connection that cannot give it back is closed,
 * which frees it.
 */
export async function holdNamedLock<T>(
  pool: Pool,
  name: string,
  timeoutSeconds: number,
  work: (connection: PoolConnection) => Promise<T>,
): Promise<{ readonly acquired: true; readonly value: T } | { readonly acquired: false }> {
  const connection = await pool.getConnection();
  let reusable = true;
  try {
    let got: unknown;
    try {
      const [rows] = await connection.query<RowDataPacket[]>("SELECT GET_LOCK(?, ?) AS got", [
        name,
        timeoutSeconds,
      ]);
      got = rows[0]?.got;
    } catch (error) {
      reusable = false;
      throw error;
    }
    if (Number(got) !== 1) return { acquired: false };
    try {
      return { acquired: true, value: await work(connection) };
    } finally {
      try {
        await connection.query("SELECT RELEASE_LOCK(?)", [name]);
      } catch {
        reusable = false;
      }
    }
  } finally {
    if (reusable) connection.release();
    else connection.destroy();
  }
}
