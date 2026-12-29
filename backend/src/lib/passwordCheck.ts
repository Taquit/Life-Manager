import bcrypt from "bcryptjs";
import { query } from "../db";

const MAX_ATTEMPTS = 5;
const WINDOW_MINUTES = 15;

// Comprueba la contrasena actual antes de una accion delicada. Devuelve el error para la app, o
// null si es correcta.
export async function checkCurrentPassword(
  userId: string,
  password: unknown
): Promise<{ status: 400 | 403 | 429; error: string } | null> {
  if (typeof password !== "string" || !password) {
    return { status: 400, error: "Escribe tu contraseña actual" };
  }

  // El intento se descuenta antes de comparar: las peticiones simultaneas no evitan el limite
  const attempt = await query(
    `INSERT INTO public.password_attempts AS pa (user_id, attempts) VALUES ($1, 1)
     ON CONFLICT (user_id) DO UPDATE SET
       attempts = CASE WHEN pa.window_start < now() - make_interval(mins => $2) THEN 1 ELSE pa.attempts + 1 END,
       window_start = CASE WHEN pa.window_start < now() - make_interval(mins => $2) THEN now() ELSE pa.window_start END
     RETURNING attempts`,
    [userId, WINDOW_MINUTES]
  );
  if (attempt.rows[0].attempts > MAX_ATTEMPTS) {
    return {
      status: 429,
      error: `Demasiados intentos. Espera ${WINDOW_MINUTES} minutos y vuelve a probar.`,
    };
  }

  const found = await query(`SELECT password FROM public.users WHERE id = $1`, [userId]);
  if (!found.rows[0] || !(await bcrypt.compare(password, found.rows[0].password))) {
    // 403 y no 401: la app tomaria un 401 como sesion vencida
    return { status: 403, error: "La contraseña actual no es correcta" };
  }

  await query(`DELETE FROM public.password_attempts WHERE user_id = $1`, [userId]);
  return null;
}
