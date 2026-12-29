import type { Run } from "../db";
import { getTables } from "../db";
import { localDate, monthOf } from "./dates";

const THRESHOLDS = [100, 80];

export interface BudgetAlert {
  categoryId: string;
  categoryName: string;
  threshold: number;
  total: number;
  budget: number;
}

// Registra los limites que se acaban de cruzar y devuelve el mayor, o null si no hay aviso nuevo.
// Un fallo aqui no debe impedir guardar el gasto.
export async function checkBudget(
  run: Run,
  userId: string,
  categoryId: string | number | null | undefined,
  date: Date,
  timeZone: string
): Promise<BudgetAlert | null> {
  if (!categoryId) return null;
  const month = monthOf(localDate(new Date(), timeZone));
  if (monthOf(localDate(date, timeZone)) !== month) return null;

  try {
    const { categoryTable, transactionTable } = await getTables();
    const found = await run(
      `SELECT c.id, c.name, c.budget,
              (SELECT COALESCE(SUM(t.amount), 0) FROM ${transactionTable} t
               WHERE t.user_id = $2 AND t.category_id = c.id AND t.type = 'gasto'
                 AND t.date >= ($3::date::timestamp AT TIME ZONE $4)
                 AND t.date < (($3::date + interval '1 month')::timestamp AT TIME ZONE $4)) AS total
       FROM ${categoryTable} c
       WHERE c.id = $1 AND c.budget > 0`,
      [categoryId, userId, `${month}-01`, timeZone]
    );
    const row = found.rows[0];
    if (!row) return null;

    const total = Number(row.total);
    const budget = Number(row.budget);
    const crossed = THRESHOLDS.filter((threshold) => total * 100 >= budget * threshold);
    if (crossed.length === 0) return null;

    const inserted = await run(
      `INSERT INTO public.budget_alerts (user_id, category_id, period, threshold)
       SELECT $1, $2, $3::date, unnest($4::int[])
       ON CONFLICT DO NOTHING
       RETURNING threshold`,
      [userId, categoryId, `${month}-01`, crossed]
    );
    // Si ya se aviso del 100 %, el 80 % no aporta nada
    if (!inserted.rows.some((r) => r.threshold === crossed[0])) return null;
    return {
      categoryId: String(row.id),
      categoryName: row.name,
      threshold: crossed[0],
      total,
      budget,
    };
  } catch (err: any) {
    console.error("Error revisando el presupuesto:", err?.message);
    return null;
  }
}
