import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { ThemeTokens } from '@/constants/theme';

/** Logo y nombre de la app, para las pantallas de acceso */
export function BrandMark() {
  return (
    <View style={styles.row}>
      <Image source={require('@/assets/images/logo.png')} style={styles.logo} />
      <Text style={styles.name}>Life-Manager</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  logo: {
    width: 40,
    height: 40,
  },
  name: {
    fontSize: 17,
    fontWeight: '700',
    color: ThemeTokens.textPrimary,
  },
});
