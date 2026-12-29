// Clave con la que se reconoce un comercio: sin mayusculas, acentos, signos ni numero de sucursal.
export function merchantKey(name: string | null | undefined): string | null {
  if (!name) return null;
  const words = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  if (words.length === 0) return null;

  const isBranch = (word: string) => /^\d+$/.test(word) || word === "suc" || word === "sucursal";
  let end = words.length;
  while (end > 1 && isBranch(words[end - 1])) end -= 1;
  return words.slice(0, end).join(" ");
}
