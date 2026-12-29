import { Hono } from "hono";
import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import { query, getTables, ensureUserTable, withTransaction } from "../db";
import { authMiddleware } from "../middleware/auth";
import { checkCurrentPassword } from "../lib/passwordCheck";
import { createSession, rotateSession, revokeSession, revokeAllSessions } from "../sessions";
import { UserDTO, RegisterUserDTO, LoginDTO, UpdateUserDTO, AppEnv } from "../types";

const MIN_PASSWORD_LENGTH = 8;

export const userRoutes = new Hono<AppEnv>();

// POST /user/login
userRoutes.post("/login", async (c) => {
  const body: LoginDTO = await c.req.json().catch(() => ({} as any));
  const { email, password } = body;

  if (!email || !password) {
    return c.json({ error: "Email and password are required" }, 400);
  }

  try {
    await ensureUserTable();
    const { userTable } = await getTables();
    const result = await query(`SELECT * FROM ${userTable} WHERE email = $1`, [email]);

    if (result.rows.length === 0) {
      return c.json({ error: "User not found" }, 404);
    }

    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return c.json({ error: "Invalid password" }, 401);
    }

    const { token, refreshToken } = await createSession(user.id, user.token_version);

    const userDto: UserDTO = {
      id: user.id,
      name: user.name,
      email: user.email,
    };

    return c.json({
      message: "Login successful",
      token,
      refreshToken,
      user: userDto,
    });
  } catch (err: any) {
    return c.json({ error: "Internal server error", details: err.message }, 500);
  }
});

// POST /user/refresh: cambia el refresh token por un par nuevo (rotacion)
userRoutes.post("/refresh", async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const refreshToken = typeof body?.refreshToken === "string" ? body.refreshToken : "";
  if (!refreshToken) {
    return c.json({ error: "refreshToken es obligatorio" }, 400);
  }

  try {
    const session = await rotateSession(refreshToken);
    if (!session) {
      return c.json({ error: "Tu sesión ya no es válida. Inicia sesión de nuevo." }, 401);
    }
    return c.json(session);
  } catch (err: any) {
    // 503 y no 401: un fallo temporal no debe cerrar la sesion en la app
    console.error("Error en refresh:", err?.message);
    return c.json({ error: "No se pudo renovar la sesión. Intenta de nuevo." }, 503);
  }
});

// POST /user/logout: revoca la sesion de este dispositivo
userRoutes.post("/logout", async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const refreshToken = typeof body?.refreshToken === "string" ? body.refreshToken : "";
  if (refreshToken) {
    try {
      await revokeSession(refreshToken);
    } catch (err: any) {
      console.error("Error en logout:", err?.message);
      return c.json({ error: "No se pudo cerrar la sesión en el servidor" }, 500);
    }
  }
  return c.json({ message: "Sesión cerrada" });
});

// POST /user (Registro)
userRoutes.post("/", async (c) => {
  const body: RegisterUserDTO = await c.req.json().catch(() => ({} as any));
  const { name, email, password } = body;

  if (!name || !email || !password) {
    return c.json({ error: "Faltan datos obligatorios: name, email o password" }, 400);
  }

  try {
    await ensureUserTable();
    const { userTable } = await getTables();
    const existing = await query(`SELECT id FROM ${userTable} WHERE email = $1`, [email]);
    if (existing.rows.length > 0) {
      return c.json({ error: "El correo ya esta registrado" }, 400);
    }

    const id = randomUUID();
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const insertQuery = `
      INSERT INTO ${userTable} (id, name, email, password)
      VALUES ($1, $2, $3, $4)
      RETURNING id, name, email;
    `;
    const result = await query(insertQuery, [id, name, email, hashedPassword]);
    const savedUser = result.rows[0];

    const userDto: UserDTO = {
      id: savedUser.id,
      name: savedUser.name,
      email: savedUser.email,
    };

    return c.json(
      {
        message: "Usuario creado correctamente",
        data: userDto,
      },
      201
    );
  } catch (err: any) {
    console.error("Error creando usuario:", err);
    return c.json({ error: "Error creando usuario", details: err.message }, 500);
  }
});

// GET /user, GET /user/me, GET /user/profile (Perfil)
const getUserProfileHandler = async (c: any) => {
  const userId = c.get("userId");

  try {
    const { userTable } = await getTables();
    const result = await query(
      `SELECT id, name, email FROM ${userTable} WHERE id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      return c.json({ error: "Usuario no encontrado" }, 404);
    }

    const row = result.rows[0];
    const userDto: UserDTO = {
      id: row.id,
      name: row.name,
      email: row.email,
    };

    return c.json({
      message: "Perfil de usuario obtenido",
      data: userDto,
    });
  } catch (err: any) {
    return c.json({ error: "Error obteniendo perfil", details: err.message }, 500);
  }
};

userRoutes.get("/", authMiddleware, getUserProfileHandler);
userRoutes.get("/me", authMiddleware, getUserProfileHandler);
userRoutes.get("/profile", authMiddleware, getUserProfileHandler);


// PUT /user: cambia el nombre, o la contrasena si se confirma la actual
userRoutes.put("/", authMiddleware, async (c) => {
  const userId = c.get("userId");
  const body: UpdateUserDTO = await c.req.json().catch(() => ({} as any));
  const name = typeof body.name === "string" ? body.name.trim() : undefined;
  const { password } = body;

  if (body.name !== undefined && !name) {
    return c.json({ error: "El nombre no puede quedar vacío" }, 400);
  }
  if (password !== undefined && (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH)) {
    return c.json(
      { error: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres` },
      400
    );
  }

  try {
    const { userTable } = await getTables();
    if (body.email !== undefined) {
      // Quien cambie el correo podria recuperar la contrasena: requiere confirmar el nuevo
      const current = await query(`SELECT email FROM ${userTable} WHERE id = $1`, [userId]);
      if (body.email !== current.rows[0]?.email) {
        return c.json({ error: "Por ahora no se puede cambiar el correo" }, 400);
      }
    }

    let hashedPassword: string | null = null;
    if (password) {
      const rejected = await checkCurrentPassword(userId, body.currentPassword);
      if (rejected) return c.json({ error: rejected.error }, rejected.status);
      hashedPassword = await bcrypt.hash(password, 10);
    }

    const result = await query(
      `UPDATE ${userTable}
       SET name = COALESCE($1, name),
           password = COALESCE($2, password),
           token_version = token_version + CASE WHEN $2::text IS NULL THEN 0 ELSE 1 END
       WHERE id = $3
       RETURNING id, name, email, token_version`,
      [name ?? null, hashedPassword, userId]
    );
    const row = result.rows[0];
    if (!row) return c.json({ error: "Usuario no encontrado" }, 404);

    // Cambiar la contrasena cierra todas las sesiones; este dispositivo recibe una nueva
    let session = {};
    if (hashedPassword) {
      await revokeAllSessions(row.id);
      session = await createSession(row.id, row.token_version);
    }

    const data: UserDTO = { id: row.id, name: row.name, email: row.email };
    return c.json({ message: "Usuario actualizado correctamente", data, ...session });
  } catch (err: any) {
    return c.json({ error: "Error actualizando usuario", details: err.message }, 500);
  }
});

// DELETE /user { password, confirm: "ELIMINAR" }: borra la cuenta y todos sus datos
userRoutes.delete("/", authMiddleware, async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => ({} as any));
  if (body.confirm !== "ELIMINAR") {
    return c.json({ error: "Escribe ELIMINAR para confirmar" }, 400);
  }

  try {
    const rejected = await checkCurrentPassword(userId, body.password);
    if (rejected) return c.json({ error: rejected.error }, rejected.status);

    const { userTable, transactionTable, serviceTable, cardTable, categoryTable } = await getTables();
    await withTransaction(async (run) => {
      // En orden y no solo por cascada: funciona tambien si falta la migracion 001
      for (const table of [transactionTable, serviceTable, cardTable, categoryTable]) {
        await run(`DELETE FROM ${table} WHERE user_id = $1`, [userId]);
      }
      await run(`DELETE FROM ${userTable} WHERE id = $1`, [userId]);
    });
    return c.json({ message: "Cuenta de usuario eliminada correctamente" });
  } catch (err: any) {
    return c.json({ error: "Error eliminando usuario", details: err.message }, 500);
  }
});
