import { createHash, randomBytes, randomUUID } from "crypto";
import { QueryResult } from "pg";
import { ensureRefreshTokenTable, query, withClient } from "./db";
import { signSessionToken } from "./middleware/auth";

// La sesion solo vence tras este tiempo sin abrir la app: cada refresh reinicia el plazo
const REFRESH_TTL_DAYS = 90;
// Si la respuesta de un refresh se pierde (red movil, app cerrada), la app reintenta con el
// token anterior. Dentro de este margen no se toma como robo.
const REUSE_GRACE_SECONDS = 60;
// Los tokens revocados se conservan un tiempo para detectar si alguien reusa uno copiado
const KEEP_REVOKED_DAYS = 7;

export type SessionTokens = { token: string; refreshToken: string };

type Run = (text: string, params: any[]) => Promise<QueryResult>;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function insertRefreshToken(
  run: Run,
  userId: string,
  familyId: string
): Promise<{ id: string; refreshToken: string }> {
  const refreshToken = randomBytes(32).toString("base64url");
  const result = await run(
    `INSERT INTO public.refresh_tokens (user_id, family_id, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(days => $4))
     RETURNING id`,
    [userId, familyId, hashToken(refreshToken), REFRESH_TTL_DAYS]
  );
  return { id: result.rows[0].id, refreshToken };
}

// Abre una sesion nueva (una "familia" de refresh tokens por dispositivo)
export async function createSession(userId: string, tokenVersion: number): Promise<SessionTokens> {
  await ensureRefreshTokenTable();
  const { refreshToken } = await insertRefreshToken(query, userId, randomUUID());
  return { token: signSessionToken(userId, tokenVersion), refreshToken };
}

// Cambia un refresh token por un par nuevo. Devuelve null si la sesion ya no es valida.
export async function rotateSession(refreshToken: string): Promise<SessionTokens | null> {
  await ensureRefreshTokenTable();
  return withClient(async (client) => {
    try {
      await client.query("BEGIN");

      // FOR UPDATE: dos refresh simultaneos del mismo token se resuelven uno tras otro
      const found = await client.query(
        `SELECT rt.id, rt.user_id, rt.family_id, rt.revoked_at, rt.replaced_by,
                rt.expires_at < now() AS expired,
                rt.revoked_at > now() - make_interval(secs => $2) AS in_grace,
                u.token_version
         FROM public.refresh_tokens rt
         JOIN public.users u ON u.id = rt.user_id
         WHERE rt.token_hash = $1
         FOR UPDATE OF rt`,
        [hashToken(refreshToken), REUSE_GRACE_SECONDS]
      );
      const row = found.rows[0];

      if (!row || row.expired) {
        await client.query("ROLLBACK");
        return null;
      }

      if (row.revoked_at) {
        // Rotado hace segundos: reintento legitimo. Revocado sin sucesor (logout) o hace mas
        // tiempo: alguien uso un token copiado, se cierra la sesion de ese dispositivo.
        const legitRetry = row.replaced_by && row.in_grace;
        if (!legitRetry) {
          await client.query(
            `UPDATE public.refresh_tokens SET revoked_at = now()
             WHERE family_id = $1 AND revoked_at IS NULL`,
            [row.family_id]
          );
          await client.query("COMMIT");
          return null;
        }
      }

      const next = await insertRefreshToken((t, p) => client.query(t, p), row.user_id, row.family_id);
      await client.query(
        `UPDATE public.refresh_tokens
         SET revoked_at = COALESCE(revoked_at, now()), replaced_by = $2
         WHERE id = $1`,
        [row.id, next.id]
      );

      // Limpieza sin cron: cada refresh borra lo vencido de su propio usuario
      await client.query(
        `DELETE FROM public.refresh_tokens
         WHERE user_id = $1
           AND (expires_at < now() OR revoked_at < now() - make_interval(days => $2))`,
        [row.user_id, KEEP_REVOKED_DAYS]
      );

      await client.query("COMMIT");
      return {
        token: signSessionToken(row.user_id, row.token_version),
        refreshToken: next.refreshToken,
      };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    }
  });
}

// Logout: cierra la sesion del dispositivo dueño de este refresh token
export async function revokeSession(refreshToken: string): Promise<void> {
  await ensureRefreshTokenTable();
  await query(
    `UPDATE public.refresh_tokens SET revoked_at = now()
     WHERE revoked_at IS NULL
       AND family_id = (SELECT family_id FROM public.refresh_tokens WHERE token_hash = $1)`,
    [hashToken(refreshToken)]
  );
}

// Cambio de contraseña: cierra todas las sesiones del usuario
export async function revokeAllSessions(userId: string): Promise<void> {
  await ensureRefreshTokenTable();
  await query(
    `UPDATE public.refresh_tokens SET revoked_at = now()
     WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId]
  );
}
