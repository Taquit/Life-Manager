-- 002: columnas y tablas para pagos automaticos limpios, servicios periodicos, perfil,
-- avisos de presupuesto y tarjetas de credito.
--
-- Como aplicarla: haz una copia de seguridad y ejecuta antes la migracion 001. Luego pega este
-- archivo completo en el SQL Editor de Supabase. Va en una transaccion: si algo falla, no cambia
-- nada. No borra ni modifica movimientos y se puede ejecutar mas de una vez.
--
-- Va ANTES de desplegar el backend que la usa. El backend anterior sigue funcionando con ella.

BEGIN;

SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 1. Tablas que cambian
-- ---------------------------------------------------------------------------

-- Movimientos. type admite ademas 'pago_tarjeta': card_id es la tarjeta pagada y
-- source_card_id la cuenta desde la que se paga.
ALTER TABLE public."Transaction"
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS is_auto boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS merchant text,
  ADD COLUMN IF NOT EXISTS merchant_key text,
  ADD COLUMN IF NOT EXISTS original_text text,
  ADD COLUMN IF NOT EXISTS installments integer NOT NULL DEFAULT 1
    CONSTRAINT transaction_installments_check CHECK (installments BETWEEN 1 AND 60),
  ADD COLUMN IF NOT EXISTS source_card_id bigint
    REFERENCES public."Card"(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS possible_duplicate_of bigint
    REFERENCES public."Transaction"(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS transaction_user_date_idx
  ON public."Transaction" (user_id, date DESC, id DESC);
CREATE INDEX IF NOT EXISTS transaction_card_idx
  ON public."Transaction" (card_id, date);

-- Categorias
ALTER TABLE public."Category"
  ADD COLUMN IF NOT EXISTS budget numeric;

-- Tarjetas. needs_review marca las que la app creo sola; opening_balance es lo que se debia
-- en opening_date, el punto desde el que se calcula la deuda.
ALTER TABLE public."Card"
  ADD COLUMN IF NOT EXISTS needs_review boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS credit_limit numeric
    CONSTRAINT card_credit_limit_check CHECK (credit_limit >= 0),
  ADD COLUMN IF NOT EXISTS opening_balance numeric
    CONSTRAINT card_opening_balance_check CHECK (opening_balance >= 0),
  ADD COLUMN IF NOT EXISTS opening_date timestamptz;

-- Servicios. Se repiten cada frequency_months meses contados desde start_period (dia 1 del
-- primer mes de pago). Los que ya existen quedan mensuales desde el mes actual.
ALTER TABLE public."Service"
  ADD COLUMN IF NOT EXISTS frequency_months integer NOT NULL DEFAULT 1
    CONSTRAINT service_frequency_check CHECK (frequency_months BETWEEN 1 AND 12);

-- ---------------------------------------------------------------------------
-- 2. Tablas nuevas
-- ---------------------------------------------------------------------------

-- Un pago (u omision) por servicio y periodo. Sustituye a la columna state de "Service".
CREATE TABLE IF NOT EXISTS public.service_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  service_id bigint NOT NULL REFERENCES public."Service"(id) ON DELETE CASCADE,
  period date NOT NULL,
  status text NOT NULL DEFAULT 'pagado' CHECK (status IN ('pagado', 'omitido')),
  amount numeric,
  paid_at timestamptz NOT NULL DEFAULT now(),
  -- Borrar el gasto deshace el pago
  transaction_id bigint UNIQUE REFERENCES public."Transaction"(id) ON DELETE CASCADE,
  -- true si la app creo el gasto; false si se enlazo uno que ya existia
  created_transaction boolean NOT NULL DEFAULT false,
  UNIQUE (service_id, period)
);

-- Categoria recordada para cada comercio
CREATE TABLE IF NOT EXISTS public.merchant_categories (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  merchant_key text NOT NULL,
  type text NOT NULL,
  category_id bigint NOT NULL REFERENCES public."Category"(id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, merchant_key, type)
);

-- Avisos de presupuesto ya enviados: uno por categoria, mes y limite
CREATE TABLE IF NOT EXISTS public.budget_alerts (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  category_id bigint NOT NULL REFERENCES public."Category"(id) ON DELETE CASCADE,
  period date NOT NULL,
  threshold integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (category_id, user_id, period, threshold)
);

-- Total de un corte corregido con la cifra del estado de cuenta
CREATE TABLE IF NOT EXISTS public.card_statements (
  card_id bigint NOT NULL REFERENCES public."Card"(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  cut_date date NOT NULL,
  amount numeric NOT NULL CHECK (amount >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (card_id, cut_date)
);

-- Intentos fallidos con la contrasena actual al cambiarla o al borrar la cuenta
CREATE TABLE IF NOT EXISTS public.password_attempts (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now()
);

-- La app no usa la API REST de Supabase: sin politicas, RLS deja estas tablas cerradas ahi.
ALTER TABLE public.service_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.card_statements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_attempts ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 3. Servicios que ya existen
-- ---------------------------------------------------------------------------

-- Los que hoy estan pagados cuentan como pagados solo en el mes en que se ejecuta esto.
-- Solo ocurre la primera vez, cuando start_period todavia no existe.
DO $$
DECLARE
  this_month date := date_trunc('month', now() AT TIME ZONE 'America/Mexico_City')::date;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Service' AND column_name = 'start_period'
  ) THEN
    ALTER TABLE public."Service"
      ADD COLUMN start_period date NOT NULL
      DEFAULT date_trunc('month', now() AT TIME ZONE 'America/Mexico_City')::date;

    INSERT INTO public.service_payments (user_id, service_id, period, amount)
    SELECT user_id, id, this_month, amount
    FROM public."Service"
    WHERE lower(state) = 'pagado'
    ON CONFLICT DO NOTHING;
  END IF;
END;
$$;

COMMIT;
