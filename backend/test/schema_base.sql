-- Esquema de partida para las pruebas: el de la base real antes de las migraciones.
CREATE TABLE public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL, email text NOT NULL UNIQUE, password text NOT NULL
);
CREATE TABLE public."Category" (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id),
  name text NOT NULL, type text, color text, icon text
);
CREATE TABLE public."Card" (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id),
  alias text, banco text NOT NULL, type text, last_4 character varying(4), color text,
  linked_google boolean DEFAULT false, cut_day integer, pay_day integer
);
CREATE TABLE public."Service" (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id),
  category_id bigint REFERENCES public."Category"(id),
  name text NOT NULL, amount numeric NOT NULL, due_date date, state text, pay_day integer
);
CREATE TABLE public."Transaction" (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  category_id bigint REFERENCES public."Category"(id),
  user_id uuid NOT NULL REFERENCES public.users(id),
  card_id bigint REFERENCES public."Card"(id),
  type text, amount numeric NOT NULL, date timestamptz NOT NULL DEFAULT now(), note text, origin text
);
