export const formatMoney = (amount: number): string =>
  `${amount < 0 ? '-' : ''}$${Math.abs(amount)
    .toFixed(2)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;

// Monto escrito a mano: "1,234.50", "1234.5" o "12,5". Devuelve null si no es un monto valido.
export const parseAmountInput = (value: string): number | null => {
  let text = value.replace(/[$\s]/g, '');
  if (/^\d+,\d{1,2}$/.test(text)) text = text.replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(text)) text = text.replace(/,/g, '');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  return Math.round(Number(text) * 100) / 100;
};
