import type { Context } from "hono";
import type { AppEnv } from "../types";

// Error con un mensaje pensado para mostrarse en la app
export class InputError extends Error {}

export function failure(c: Context<AppEnv>, message: string, err: any) {
  if (err instanceof InputError) return c.json({ error: err.message }, 400);
  return c.json({ error: message, details: err.detail || err.message }, 500);
}
