-- 001: tabla de servicios, campos opcionales y relaciones entre tablas.
--
-- Como aplicarla: haz una copia de seguridad, pega el archivo completo en el SQL Editor
-- de Supabase y ejecutalo. Va en una transaccion: si algo falla, no cambia nada.
-- No borra filas y se puede ejecutar mas de una vez.
--
-- Que hace:
--   1. Crea la tabla "Service" si no existe ninguna tabla de servicios.
--   2. Permite tarjetas sin alias y transacciones sin titulo.
--      Tambien pasa last_4 y last4 a text: si una es varchar y la otra text, crear
--      cualquier tarjeta falla.
--   3. Al borrar una categoria o tarjeta, sus transacciones y servicios se conservan
--      sin esa categoria o tarjeta (ON DELETE SET NULL).
--   4. Al borrar una cuenta, se borran sus datos (ON DELETE CASCADE).
--
-- Busca las tablas con los mismos nombres que acepta backend/src/db.ts.

BEGIN;

SET LOCAL lock_timeout = '10s';

-- Devuelve la primera tabla de public que coincida, sin distinguir mayusculas.
CREATE FUNCTION pg_temp.find_table(candidates text[]) RETURNS regclass
LANGUAGE sql AS $$
  SELECT c.oid::regclass
  FROM unnest(candidates) WITH ORDINALITY AS cand(name, pos)
  JOIN pg_class c ON lower(c.relname) = lower(cand.name)
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
  ORDER BY cand.pos
  LIMIT 1;
$$;

CREATE FUNCTION pg_temp.has_column(tbl regclass, col text) RETURNS boolean
LANGUAGE sql AS $$
  SELECT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = tbl AND attname = col AND NOT attisdropped
  );
$$;

-- Sustituye las claves foraneas de una columna por una sola con la regla indicada.
CREATE FUNCTION pg_temp.set_fk(tbl regclass, col text, target regclass, on_delete text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  fk_name text;
  new_name text;
BEGIN
  IF tbl IS NULL OR target IS NULL OR NOT pg_temp.has_column(tbl, col) THEN
    RETURN;
  END IF;

  FOR fk_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
    WHERE con.conrelid = tbl AND con.contype = 'f'
      AND cardinality(con.conkey) = 1 AND att.attname = col
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', tbl, fk_name);
  END LOOP;

  SELECT relname || '_' || col || '_fkey' INTO new_name FROM pg_class WHERE oid = tbl;

  -- NOT VALID: las filas antiguas sin relacion se conservan; las nuevas si se comprueban.
  EXECUTE format(
    'ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s(id) ON DELETE %s NOT VALID',
    tbl, new_name, col, target, on_delete
  );

  BEGIN
    EXECUTE format('ALTER TABLE %s VALIDATE CONSTRAINT %I', tbl, new_name);
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE WARNING '% tiene filas cuyo % no existe en %. Se conservan sin cambios.', tbl, col, target;
  END;
END;
$$;

DO $$
DECLARE
  users_t regclass := to_regclass('public.users');
  category_t regclass := pg_temp.find_table(ARRAY['Category', 'categories']);
  card_t regclass := pg_temp.find_table(ARRAY['Card', 'cards']);
  transaction_t regclass := pg_temp.find_table(ARRAY['Transaction', 'transactions']);
  service_t regclass := pg_temp.find_table(ARRAY['Service', 'services', 'servicio_a_pagar']);
  category_id_type text;
BEGIN
  IF users_t IS NULL OR category_t IS NULL OR card_t IS NULL OR transaction_t IS NULL THEN
    RAISE EXCEPTION 'Faltan tablas: users=%, category=%, card=%, transaction=%',
      users_t, category_t, card_t, transaction_t;
  END IF;

  -- 1. Tabla de servicios
  IF service_t IS NULL THEN
    SELECT format_type(atttypid, atttypmod) INTO category_id_type
    FROM pg_attribute WHERE attrelid = category_t AND attname = 'id';

    EXECUTE format('
      CREATE TABLE public."Service" (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL,
        category_id %s,
        name text NOT NULL,
        amount numeric NOT NULL DEFAULT 0,
        due_date date,
        state text NOT NULL DEFAULT ''pendiente'',
        pay_day integer
      )', category_id_type);
    -- El backend entra como propietario; esto cierra la tabla a la API publica de Supabase.
    ALTER TABLE public."Service" ENABLE ROW LEVEL SECURITY;
    service_t := to_regclass('public."Service"');
  END IF;

  -- 2. Campos que la app permite dejar vacios
  IF pg_temp.has_column(card_t, 'alias') THEN
    EXECUTE format('ALTER TABLE %s ALTER COLUMN alias DROP NOT NULL', card_t);
  END IF;
  IF pg_temp.has_column(transaction_t, 'title') THEN
    EXECUTE format('ALTER TABLE %s ALTER COLUMN title DROP NOT NULL', transaction_t);
  END IF;

  IF pg_temp.has_column(card_t, 'last_4') THEN
    EXECUTE format('ALTER TABLE %s ALTER COLUMN last_4 TYPE text', card_t);
  END IF;
  IF pg_temp.has_column(card_t, 'last4') THEN
    EXECUTE format('ALTER TABLE %s ALTER COLUMN last4 TYPE text', card_t);
  END IF;

  -- 3. Borrar una categoria o tarjeta conserva lo que la usaba
  PERFORM pg_temp.set_fk(transaction_t, 'category_id', category_t, 'SET NULL');
  PERFORM pg_temp.set_fk(transaction_t, 'card_id', card_t, 'SET NULL');
  PERFORM pg_temp.set_fk(service_t, 'category_id', category_t, 'SET NULL');

  -- 4. Borrar una cuenta borra sus datos
  PERFORM pg_temp.set_fk(category_t, 'user_id', users_t, 'CASCADE');
  PERFORM pg_temp.set_fk(card_t, 'user_id', users_t, 'CASCADE');
  PERFORM pg_temp.set_fk(transaction_t, 'user_id', users_t, 'CASCADE');
  PERFORM pg_temp.set_fk(service_t, 'user_id', users_t, 'CASCADE');
END;
$$;

COMMIT;
