import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link } from 'expo-router';
import { BrandMark } from '@/components/BrandMark';
import { FormScrollView, KeyboardAvoider } from '@/components/KeyboardForm';
import { ThemeTokens, Radii } from '@/constants/theme';
import { CharacterImages } from '@/constants/images';
import { useAuth } from '@/context/AuthContext';
import api from '@/services/api';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();

  const handleLogin = async () => {
    if (!email || !password) {
      Alert.alert('Error', 'Por favor ingresa correo y contraseña.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post('/user/login', {
        email: email.trim(),
        password,
      });

      const token = res.data.token;
      if (token) {
        await login(token, res.data.refreshToken);
      } else {
        Alert.alert('Error', 'No se recibió el token de autenticación.');
      }
    } catch (error: any) {
      console.error('Error en login:', error);
      const serverMessage =
        error.response?.data?.error ||
        error.response?.data?.details ||
        error.message ||
        'Credenciales incorrectas o problema en el servidor.';
      Alert.alert('Error', serverMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoider>
        <FormScrollView contentContainerStyle={styles.container}>
          {/* Brand */}
          <View style={styles.brandContainer}>
            <Image
              source={CharacterImages.melody}
              style={styles.brandImage}
              resizeMode="contain"
            />
            <BrandMark />
            <Text style={styles.title}>Bienvenido de nuevo</Text>
            <Text style={styles.subtitle}>Inicia sesión para gestionar tus finanzas</Text>
          </View>

          {/* Form */}
          <View style={styles.form}>
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Correo electrónico</Text>
              <TextInput
                style={styles.textInput}
                placeholder="tu_correo@ejemplo.com"
                placeholderTextColor={ThemeTokens.placeholder}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Contraseña</Text>
              <TextInput
                style={styles.textInput}
                placeholder="••••••••"
                placeholderTextColor={ThemeTokens.placeholder}
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />
              <Link
                href={{ pathname: '/forgot-password', params: { email: email.trim() } }}
                asChild
              >
                <Pressable style={styles.forgotLink} hitSlop={8}>
                  <Text style={styles.linkHighlight}>¿Olvidaste tu contraseña?</Text>
                </Pressable>
              </Link>
            </View>

            <Pressable
              style={[styles.primaryButton, loading && { opacity: 0.7 }]}
              onPress={handleLogin}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>Iniciar sesión</Text>
              )}
            </Pressable>
          </View>

          {/* Footer Link */}
          <View style={styles.footerLinkContainer}>
            <Text style={styles.footerText}>¿No tienes una cuenta? </Text>
            <Link href="/register" asChild>
              <Pressable>
                <Text style={styles.linkHighlight}>Regístrate aquí</Text>
              </Pressable>
            </Link>
          </View>
        </FormScrollView>
      </KeyboardAvoider>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: ThemeTokens.background,
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 24,
  },
  brandContainer: {
    marginBottom: 32,
  },
  brandImage: {
    width: 72,
    height: 72,
    alignSelf: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: ThemeTokens.textPrimary,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    color: ThemeTokens.textSecondary,
  },
  form: {
    gap: 18,
  },
  inputGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: ThemeTokens.textSecondary,
  },
  textInput: {
    backgroundColor: ThemeTokens.surface,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    borderRadius: Radii.input,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: ThemeTokens.textPrimary,
    fontSize: 15,
  },
  primaryButton: {
    backgroundColor: ThemeTokens.brandFill,
    borderRadius: Radii.button,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  forgotLink: {
    alignSelf: 'flex-end',
    marginTop: 4,
  },
  footerLinkContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 32,
  },
  footerText: {
    fontSize: 13.5,
    color: ThemeTokens.textSecondary,
  },
  linkHighlight: {
    fontSize: 13.5,
    fontWeight: '700',
    color: ThemeTokens.brandText,
  },
});