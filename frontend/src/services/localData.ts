import AsyncStorage from '@react-native-async-storage/async-storage';

// Al eliminar la cuenta no debe quedar nada de ella en el telefono
export const clearLocalData = async (): Promise<void> => {
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(
    keys.filter((key) => key.startsWith('@moneyapp_') || key === '@debug_notifications')
  );
};
