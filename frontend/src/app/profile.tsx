import React, { useCallback, useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { SymbolView, SymbolViewProps } from 'expo-symbols';
import { DeleteAccountSheet, NameSheet, PasswordSheet } from '@/components/profile/AccountSheets';
import { ThemeTokens, Radii } from '@/constants/theme';
import { userApi, getApiErrorMessage } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { getReviewNotices, needsAttention } from '@/services/reviewNotices';
import { User } from '@/types';

export default function ProfileScreen() {
  const router = useRouter();
  const { logout } = useAuth();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sheet, setSheet] = useState<'name' | 'password' | 'delete' | null>(null);
  const [toReview, setToReview] = useState(0);

  useFocusEffect(
    useCallback(() => {
      getReviewNotices().then((notices) => setToReview(notices.filter(needsAttention).length));
    }, [])
  );

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const data = await userApi.getProfile();
        setUser(data);
      } catch (err) {
        console.error('Error cargando perfil:', err);
      } finally {
        setLoading(false);
      }
    };
    loadProfile();
  }, []);

  const handleLogout = () => {
    Alert.alert(
      'Cerrar Sesión',
      '¿Estás seguro de que deseas salir de tu cuenta?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Cerrar Sesión',
          style: 'destructive',
          onPress: async () => {
            try {
              await logout();
            } catch (err) {
              Alert.alert('Error', getApiErrorMessage(err));
            }
          },
        },
      ]
    );
  };

  const userInitial = user?.name ? user.name.trim().charAt(0).toUpperCase() : 'U';

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <SymbolView
            name={{ ios: 'chevron.backward', android: 'arrow_back', web: 'arrow_back' }}
            size={22}
            tintColor={ThemeTokens.textPrimary}
          />
        </Pressable>
        <Text style={styles.headerTitle}>Mi Perfil</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {loading ? (
          <ActivityIndicator size="large" color={ThemeTokens.brandFill} style={{ marginTop: 40 }} />
        ) : (
          <>
            {/* Tarjeta de Usuario */}
            <View style={styles.userCard}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{userInitial}</Text>
              </View>
              <Text style={styles.userName}>{user?.name || 'Usuario'}</Text>
              <Text style={styles.userEmail}>{user?.email || 'Sin correo'}</Text>
              {user && (
                <Pressable onPress={() => setSheet('name')} hitSlop={8}>
                  <Text style={styles.editLink}>Editar nombre</Text>
                </Pressable>
              )}
            </View>

            {/* Seccion de Ajustes y Permisos */}
            <View style={styles.section}>
              <Text style={styles.sectionHeader}>SISTEMA Y PERMISOS</Text>

              <MenuItem
                title="Permisos de notificaciones"
                subtitle="Para registrar tus pagos solos"
                icon={{ ios: 'lock.shield', android: 'security', web: 'security' }}
                onPress={() => router.push('/permissions' as any)}
              />
              <MenuItem
                title="Recordatorios"
                subtitle="Avisos antes de que venza un pago"
                icon={{ ios: 'bell.fill', android: 'notifications', web: 'notifications' }}
                onPress={() => router.push('/reminders' as any)}
              />
              <MenuItem
                title="Depurador de notificaciones"
                subtitle="Ver historial de eventos en segundo plano"
                icon={{ ios: 'hammer.fill', android: 'build', web: 'build' }}
                onPress={() => router.push('/(tabs)/debug-notifications' as any)}
              />
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionHeader}>PAGOS AUTOMÁTICOS</Text>
              <MenuItem
                title="Avisos por revisar"
                subtitle={toReview > 0 ? `${toReview} sin revisar` : 'Los que no se registraron solos'}
                icon={{ ios: 'tray.fill', android: 'inbox', web: 'inbox' }}
                onPress={() => router.push('/review-notices' as any)}
              />
              <MenuItem
                title="Limpiar movimientos"
                subtitle="Conceptos largos y promociones ya guardadas"
                icon={{ ios: 'wand.and.stars', android: 'cleaning_services', web: 'cleaning_services' }}
                onPress={() => router.push('/cleanup' as any)}
              />
            </View>

            {/* Acciones de Sesion */}
            <View style={styles.section}>
              <Text style={styles.sectionHeader}>CUENTA</Text>

              <MenuItem
                title="Cambiar contraseña"
                subtitle="Cierra la sesión en tus otros dispositivos"
                icon={{ ios: 'key.fill', android: 'key', web: 'key' }}
                onPress={() => setSheet('password')}
              />

              <Pressable style={styles.logoutButton} onPress={handleLogout}>
                <SymbolView
                  name={{ ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' }}
                  size={20}
                  tintColor={ThemeTokens.expenseText}
                />
                <Text style={styles.logoutButtonText}>Cerrar Sesión</Text>
              </Pressable>

              <Pressable style={styles.deleteLink} onPress={() => setSheet('delete')}>
                <Text style={styles.deleteLinkText}>Eliminar mi cuenta</Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>

      {sheet === 'name' && user && (
        <NameSheet
          user={user}
          onClose={() => setSheet(null)}
          onSaved={(saved) => {
            setUser(saved);
            setSheet(null);
          }}
        />
      )}
      {sheet === 'password' && <PasswordSheet onClose={() => setSheet(null)} />}
      {sheet === 'delete' && <DeleteAccountSheet onClose={() => setSheet(null)} />}
    </SafeAreaView>
  );
}

function MenuItem({
  title,
  subtitle,
  icon,
  onPress,
}: {
  title: string;
  subtitle: string;
  icon: SymbolViewProps['name'];
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.menuItem} onPress={onPress}>
      <View style={styles.menuIconContainer}>
        <SymbolView name={icon} size={20} tintColor={ThemeTokens.brandText} />
      </View>
      <View style={styles.menuDetails}>
        <Text style={styles.menuTitle}>{title}</Text>
        <Text style={styles.menuSubtitle}>{subtitle}</Text>
      </View>
      <SymbolView
        name={{ ios: 'chevron.forward', android: 'chevron_right', web: 'chevron_right' }}
        size={16}
        tintColor={ThemeTokens.textTertiary}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: ThemeTokens.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: ThemeTokens.textPrimary,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: Radii.icon,
    backgroundColor: ThemeTokens.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  userCard: {
    backgroundColor: ThemeTokens.surface,
    borderRadius: Radii.card,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    marginBottom: 24,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: ThemeTokens.brandDeepSurface,
    borderWidth: 2,
    borderColor: ThemeTokens.brandFill,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  avatarText: {
    fontSize: 28,
    fontWeight: '700',
    color: ThemeTokens.brandSoftText,
  },
  userName: {
    fontSize: 20,
    fontWeight: '700',
    color: ThemeTokens.textPrimary,
    marginBottom: 4,
  },
  userEmail: {
    fontSize: 14,
    color: ThemeTokens.textSecondary,
  },
  editLink: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: '600',
    color: ThemeTokens.brandText,
  },
  deleteLink: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  deleteLinkText: {
    fontSize: 14,
    color: ThemeTokens.textTertiary,
    textDecorationLine: 'underline',
  },
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: ThemeTokens.textTertiary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 10,
    paddingLeft: 4,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ThemeTokens.surface,
    borderRadius: Radii.card,
    padding: 16,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    marginBottom: 10,
  },
  menuIconContainer: {
    width: 40,
    height: 40,
    borderRadius: Radii.icon,
    backgroundColor: ThemeTokens.surfaceTrack,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  menuDetails: {
    flex: 1,
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: ThemeTokens.textPrimary,
    marginBottom: 2,
  },
  menuSubtitle: {
    fontSize: 12,
    color: ThemeTokens.textSecondary,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ThemeTokens.surface,
    borderWidth: 1,
    borderColor: ThemeTokens.expenseText,
    borderRadius: Radii.button,
    paddingVertical: 14,
    gap: 10,
  },
  logoutButtonText: {
    color: ThemeTokens.expenseText,
    fontSize: 15,
    fontWeight: '700',
  },
});
