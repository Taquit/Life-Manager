// Turnos por clave: leer, cambiar y guardar en AsyncStorage no es atomico, y dos avisos a la vez
// se borrarian uno al otro.
const tails = new Map<string, Promise<unknown>>();

export const withLock = <T>(key: string, work: () => Promise<T>): Promise<T> => {
  const run = (tails.get(key) ?? Promise.resolve()).then(work, work);
  tails.set(
    key,
    run.catch(() => undefined)
  );
  return run;
};
