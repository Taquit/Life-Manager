import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { transactionsToCsv } from '../utils/csv';
import { transactionsApi } from './api';

const PREFIX = 'movimientos_';
// La app que lo recibe puede tardar en copiarlo
const DELETE_AFTER_MS = 60 * 1000;

const deletePrevious = () => {
  for (const item of Paths.cache.list()) {
    if (item instanceof File && item.name.startsWith(PREFIX)) item.delete();
  }
};

// Descarga todos los movimientos del periodo y abre el menu para compartir el archivo.
// Devuelve cuantos eran; con 0 no crea nada.
export const exportTransactions = async (from: string, to: string): Promise<number> => {
  const transactions = await transactionsApi.getEverything({ from, to });
  if (transactions.length === 0) return 0;

  const csv = transactionsToCsv(transactions);
  const name = `${PREFIX}${from}_a_${to}.csv`;

  if (Platform.OS === 'web') {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
    return transactions.length;
  }

  deletePrevious();
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(csv);
  try {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      UTI: 'public.comma-separated-values-text',
      dialogTitle: 'Exportar movimientos',
    });
  } finally {
    setTimeout(() => {
      if (file.exists) file.delete();
    }, DELETE_AFTER_MS);
  }
  return transactions.length;
};
