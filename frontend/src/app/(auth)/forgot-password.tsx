import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ThemeTokens, Radii } from '@/constants/theme';
import { getApiErrorMessage, userApi } from '@/services/api';

const MIN_PASSWORD_LENGTH = 8;

type Step = 'email' | 'code' | 'done';

const COPY: Record<Step, { title: string; button: string }> = {
  email: { title: 'Recupera tu contraseña', button: 'Enviar código' },
  code: { title: 'Revisa tu correo', button: 'Cambiar contraseña' },
  done: { title: 'Contraseña actualizada', button: 'Iniciar sesión' },
};

export default function ForgotPassword() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(params.email ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const subtitle = {
    email: 'Te enviaremos un código de 6 dígitos a tu correo',
    code: `Si ${email.trim()} tiene una cuenta, recibirá un código que vence en 15 minutos`,
    done: 'Cerramos las sesiones abiertas. Entra con tu nueva contraseña',
  }[step];

  const run = async (action: () => Promise<void>) => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await action();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const sendCode = () => {
    if (!email.trim()) {
      setError('Ingresa tu correo.');
      return;
    }
    run(async () => {
      await userApi.forgotPassword(email.trim());
      if (step === 'code') {
        setNotice('Solicitud recibida. Si no llega en un minuto, revisa spam y vuelve a pedirlo.');
      }
      setStep('code');
    });
  };

  const changePassword = () => {
    if (code.length !== 6) {
      setError('Ingresa el código de 6 dígitos.');
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    run(async () => {
      await userApi.resetPassword({ email: email.trim(), code, password });
      setStep('done');
    });
  };

  const goBack = () => {
    if (step === 'code') {
      setError('');
      setNotice('');
      setCode('');
      setStep('email');
    } else {
      router.replace('/login');
    }
  };

  const onSubmit = { email: sendCode, code: changePassword, done: () => router.replace('/login') }[step];

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable
          onPress={goBack}
          style={styles.backButton}
          disabled={loading}
          accessibilityRole="button"
          accessibilityLabel="Volver"
        >
          <SymbolView
            name={{ ios: 'chevron.backward', android: 'arrow_back', web: 'arrow_back' }}
            size={20}
            tintColor={ThemeTokens.textPrimary}
          />
        </Pressable>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.brandContainer}>
            <Text style={styles.eyebrow}>MONEY_APP</Text>
            <Text style={styles.title}>{COPY[step].title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>

          <View style={styles.form}>
            {step === 'email' && (
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Correo electrónico</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="tu_correo@ejemplo.com"
                  placeholderTextColor={ThemeTokens.placeholder}
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  editable={!loading}
                />
              </View>
            )}

            {step === 'code' && (
              <>
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Código</Text>
                  <TextInput
                    style={[styles.textInput, styles.codeInput]}
                    placeholder="000000"
                    placeholderTextColor={ThemeTokens.placeholder}
                    value={code}
                    onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
                    keyboardType="number-pad"
                    autoComplete="one-time-code"
                  />
                </View>
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Nueva contraseña</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres`}
                    placeholderTextColor={ThemeTokens.placeholder}
                    secureTextEntry
                    autoComplete="new-password"
                    value={password}
                    onChangeText={setPassword}
                  />
                </View>
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Confirmar contraseña</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="••••••••"
                    placeholderTextColor={ThemeTokens.placeholder}
                    secureTextEntry
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                  />
                </View>
              </>
            )}

            {!!error && (
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
            )}
            {!!notice && <Text style={styles.notice}>{notice}</Text>}

            <Pressable
              style={[styles.primaryButton, loading && { opacity: 0.7 }]}
              onPress={onSubmit}
              disabled={loading}
              accessibilityRole="button"
            >
              {loading ? (
                <ActivityIndicator color="#0D0B1A" />
              ) : (
                <Text style={styles.primaryButtonText}>{COPY[step].button}</Text>
              )}
            </Pressable>

            {step === 'code' && (
              <Pressable
                style={styles.resend}
                onPress={sendCode}
                disabled={loading}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text style={styles.linkHighlight}>Reenviar código</Text>
              </Pressable>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: ThemeTokens.background,
  },
  flex: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: Radii.icon,
    backgroundColor: ThemeTokens.surface,
    alignItems: 'center',
    justifyContent: 'center',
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
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    color: ThemeTokens.brandText,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 8,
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
  codeInput: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 8,
    textAlign: 'center',
  },
  error: {
    fontSize: 13.5,
    color: ThemeTokens.expenseText,
  },
  notice: {
    fontSize: 13.5,
    color: ThemeTokens.incomeText,
  },
  primaryButton: {
    backgroundColor: ThemeTokens.brandFill,
    borderRadius: Radii.button,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryButtonText: {
    color: '#0D0B1A',
    fontSize: 15,
    fontWeight: '700',
  },
  resend: {
    alignSelf: 'center',
  },
  linkHighlight: {
    fontSize: 13.5,
    fontWeight: '700',
    color: ThemeTokens.brandText,
  },
});
