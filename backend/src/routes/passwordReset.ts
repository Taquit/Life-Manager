import { Hono } from "hono";
import bcrypt from "bcryptjs";
import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { Resource } from "sst";
import { query, ensurePasswordResetTable } from "../db";
import { isMailerConfigured, sendPasswordResetEmail } from "../mailer";
import { revokeAllSessions } from "../sessions";
import { AppEnv, ForgotPasswordDTO, ResetPasswordDTO } from "../types";

const CODE_TTL_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
const MAX_CODES_PER_DAY = 5;
const MIN_PASSWORD_LENGTH = 8;

export const passwordResetRoutes = new Hono<AppEnv>();

// El codigo solo tiene 6 digitos: se guarda como HMAC para que leer la tabla no baste para obtenerlo
function hashCode(userId: string, code: string): string {
  const secret = (Resource as any).JWT_SECRET?.value || process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET no esta configurado");
  return createHmac("sha256", secret).update(`password-reset:${userId}:${code}`).digest("hex");
}

// POST /user/forgot-password (envia un codigo al correo)
passwordResetRoutes.post("/forgot-password", async (c) => {
  const body: ForgotPasswordDTO = await c.req.json().catch(() => ({} as any));
  const email = typeof body?.email === "string" ? body.email.trim() : "";

  if (!email) {
    return c.json({ error: "El correo es obligatorio" }, 400);
  }
  if (!isMailerConfigured()) {
    console.error("Recuperacion de contrasena: faltan los secretos SMTP_USER y SMTP_PASSWORD");
    return c.json({ error: "El envío de correos no está configurado todavía" }, 503);
  }

  // Misma respuesta exista o no la cuenta, para no revelar que correos estan registrados
  const accepted = {
    message: "Si el correo está registrado, recibirás un código para cambiar tu contraseña",
  };

  try {
    await ensurePasswordResetTable();
    const found = await query(`SELECT id, email FROM public.users WHERE email = $1`, [email]);
    const user = found.rows[0];
    if (!user) return c.json(accepted);

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");

    // No devuelve fila si se pidio otro codigo hace menos de un minuto o se llego al limite diario
    const saved = await query(
      `INSERT INTO public.password_resets AS pr (user_id, code_hash, expires_at)
       VALUES ($1, $2, now() + make_interval(mins => $3))
       ON CONFLICT (user_id) DO UPDATE SET
         code_hash = EXCLUDED.code_hash,
         expires_at = EXCLUDED.expires_at,
         attempts = 0,
         sent_at = now(),
         sent_count = CASE WHEN pr.window_start < now() - interval '1 day' THEN 1 ELSE pr.sent_count + 1 END,
         window_start = CASE WHEN pr.window_start < now() - interval '1 day' THEN now() ELSE pr.window_start END
       WHERE pr.sent_at <= now() - make_interval(secs => $4)
         AND (pr.sent_count < $5 OR pr.window_start < now() - interval '1 day')
       RETURNING user_id`,
      [user.id, hashCode(user.id, code), CODE_TTL_MINUTES, RESEND_SECONDS, MAX_CODES_PER_DAY]
    );
    if (saved.rows.length === 0) return c.json(accepted);

    try {
      await sendPasswordResetEmail(user.email, code, CODE_TTL_MINUTES);
    } catch (err: any) {
      console.error("Error enviando el codigo de recuperacion:", err?.message);
      // El correo no salio: se permite reintentar sin esperar ni gastar un envio
      await query(
        `UPDATE public.password_resets
         SET sent_at = '-infinity', sent_count = sent_count - 1, expires_at = now()
         WHERE user_id = $1`,
        [user.id]
      );
      return c.json({ error: "No se pudo enviar el correo. Intenta de nuevo más tarde." }, 502);
    }

    return c.json(accepted);
  } catch (err: any) {
    console.error("Error en forgot-password:", err?.message);
    return c.json({ error: "No se pudo procesar la solicitud" }, 500);
  }
});

// POST /user/reset-password (cambia la contrasena con el codigo)
passwordResetRoutes.post("/reset-password", async (c) => {
  const body: ResetPasswordDTO = await c.req.json().catch(() => ({} as any));
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";

  if (!email || !code || !password) {
    return c.json({ error: "Faltan datos obligatorios: email, code o password" }, 400);
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return c.json(
      { error: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres` },
      400
    );
  }

  const invalid = { error: "El código no es válido o ya venció" };

  try {
    await ensurePasswordResetTable();

    // Cada intento se descuenta antes de comparar, asi las peticiones simultaneas no evitan el limite
    const attempt = await query(
      `UPDATE public.password_resets pr
       SET attempts = pr.attempts + 1
       FROM public.users u
       WHERE u.id = pr.user_id AND u.email = $1
         AND pr.expires_at > now() AND pr.attempts < $2
       RETURNING pr.user_id, pr.code_hash`,
      [email, MAX_ATTEMPTS]
    );
    const row = attempt.rows[0];
    if (!row) return c.json(invalid, 400);

    const expected = Buffer.from(row.code_hash, "hex");
    const received = Buffer.from(hashCode(row.user_id, code), "hex");
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      return c.json(invalid, 400);
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Consumir el codigo y cambiar la contrasena en una sola sentencia: el codigo sirve una vez
    const updated = await query(
      `WITH used AS (
         DELETE FROM public.password_resets
         WHERE user_id = $1 AND code_hash = $2
         RETURNING user_id
       )
       UPDATE public.users u SET password = $3, token_version = u.token_version + 1
       FROM used WHERE u.id = used.user_id
       RETURNING u.id`,
      [row.user_id, row.code_hash, hashedPassword]
    );
    if (updated.rows.length === 0) return c.json(invalid, 400);
    await revokeAllSessions(row.user_id);

    return c.json({ message: "Contraseña actualizada correctamente" });
  } catch (err: any) {
    console.error("Error en reset-password:", err?.message);
    return c.json({ error: "No se pudo cambiar la contraseña" }, 500);
  }
});
