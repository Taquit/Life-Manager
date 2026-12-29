import { useState } from 'react';
import { Alert } from 'react-native';
import { Button, Field, Input, Notice, Sheet } from '@/components/ui/Form';
import { useAuth } from '@/context/AuthContext';
import { getApiErrorMessage, userApi } from '@/services/api';
import { clearLocalData } from '@/services/localData';
import { User } from '@/types';

const MIN_PASSWORD_LENGTH = 8;

const useSubmit = () => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(getApiErrorMessage(err));
      setBusy(false);
    }
  };
  return { busy, error, setError, submit };
};

export function NameSheet({
  user,
  onClose,
  onSaved,
}: {
  user: User;
  onClose: () => void;
  onSaved: (user: User) => void;
}) {
  const [name, setName] = useState(user.name);
  const { busy, error, submit } = useSubmit();
  return (
    <Sheet visible title="Editar nombre" onClose={onClose}>
      <Field label="Nombre">
        <Input value={name} onChangeText={setName} autoFocus />
      </Field>
      {error && <Notice tone="error">{error}</Notice>}
      <Button
        title="Guardar"
        loading={busy}
        disabled={!name.trim()}
        onPress={() => submit(async () => onSaved(await userApi.updateProfile({ name: name.trim() })))}
      />
    </Sheet>
  );
}

export function PasswordSheet({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const { busy, error, setError, submit } = useSubmit();

  const handleSave = () => {
    if (password.length < MIN_PASSWORD_LENGTH) {
      return setError(`La contraseña nueva necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
    }
    if (password !== repeated) return setError('Las contraseñas nuevas no coinciden.');
    submit(async () => {
      await userApi.updateProfile({ password, currentPassword: current });
      onClose();
      Alert.alert('Contraseña cambiada', 'Se cerró la sesión en tus otros dispositivos.');
    });
  };

  return (
    <Sheet visible title="Cambiar contraseña" onClose={onClose}>
      <Field label="Contraseña actual">
        <Input value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" autoComplete="current-password" />
      </Field>
      <Field label="Contraseña nueva" hint={`Al menos ${MIN_PASSWORD_LENGTH} caracteres.`}>
        <Input value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="new-password" />
      </Field>
      <Field label="Repite la contraseña nueva">
        <Input value={repeated} onChangeText={setRepeated} secureTextEntry autoCapitalize="none" autoComplete="new-password" />
      </Field>
      {error && <Notice tone="error">{error}</Notice>}
      <Button title="Cambiar contraseña" loading={busy} disabled={!current} onPress={handleSave} />
    </Sheet>
  );
}

export function DeleteAccountSheet({ onClose }: { onClose: () => void }) {
  const { logout } = useAuth();
  const [password, setPassword] = useState('');
  const [word, setWord] = useState('');
  const { busy, error, submit } = useSubmit();
  return (
    <Sheet visible title="Eliminar cuenta" onClose={onClose}>
      <Notice tone="error">
        Se borran tu cuenta y todos tus movimientos, tarjetas, servicios y categorías. No se puede
        deshacer. Si quieres conservarlos, expórtalos antes desde Reportes.
      </Notice>
      <Field label="Tu contraseña">
        <Input value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" />
      </Field>
      <Field label="Escribe ELIMINAR para confirmar">
        <Input value={word} onChangeText={setWord} autoCapitalize="characters" autoCorrect={false} />
      </Field>
      {error && <Notice tone="error">{error}</Notice>}
      <Button
        title="Eliminar mi cuenta"
        kind="danger"
        loading={busy}
        disabled={!password || word.trim() !== 'ELIMINAR'}
        onPress={() =>
          submit(async () => {
            await userApi.deleteAccount(password);
            await clearLocalData();
            await logout();
          })
        }
      />
    </Sheet>
  );
}
