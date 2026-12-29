import { Context, Next } from "hono";
import jwt from "jsonwebtoken";
import { Resource } from "sst";
import { query, ensureUserTable } from "../db";
import { AppEnv } from "../types";

function getJwtSecret(): string {
  return (Resource as any).JWT_SECRET?.value || process.env.JWT_SECRET || "";
}

export function signSessionToken(userId: string, tokenVersion: number): string {
  return jwt.sign({ user_id: userId, token_version: tokenVersion }, getJwtSecret(), {
    // Corto a proposito: la sesion larga la mantiene el refresh token (ver sessions.ts)
    expiresIn: "15m",
  });
}

export const authMiddleware = async (c: Context<AppEnv>, next: Next) => {
  const authHeader = c.req.header("Authorization") || c.req.header("authorization");

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return c.json({ error: "Token missing or invalid format" }, 401);
  }

  const token = authHeader.split(" ")[1];

  let userId: string | undefined;
  let tokenVersion: number;
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as {
      user_id?: string;
      userId?: string;
      id?: string;
      token_version?: number;
    };

    userId = decoded.user_id || decoded.userId || decoded.id;
    // Los tokens emitidos antes de existir token_version equivalen a la version inicial
    tokenVersion = decoded.token_version ?? 0;
  } catch (err: any) {
    return c.json({ error: "Invalid or expired token", details: err.message }, 401);
  }
  if (!userId) {
    return c.json({ error: "Invalid token payload: missing user identifier" }, 401);
  }

  let currentVersion: number | undefined;
  try {
    await ensureUserTable();
    const result = await query(`SELECT token_version FROM public.users WHERE id = $1`, [userId]);
    currentVersion = result.rows[0]?.token_version;
  } catch (err: any) {
    // No es un 401: la app borraria una sesion valida por un fallo temporal de la base de datos
    console.error("Error verificando la sesion:", err?.message);
    return c.json({ error: "No se pudo verificar la sesión. Intenta de nuevo." }, 503);
  }
  if (currentVersion !== tokenVersion) {
    return c.json({ error: "Tu sesión ya no es válida. Inicia sesión de nuevo." }, 401);
  }

  c.set("userId", userId);
  await next();
};
