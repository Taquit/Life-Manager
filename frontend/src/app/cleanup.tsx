import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Button, Notice, ScreenHeader } from '@/components/ui/Form';
import { Radii, ThemeTokens } from '@/constants/theme';
import { getApiErrorMessage, transactionsApi } from '@/services/api';
import { CleanupKind, CleanupProposal, planCleanup } from '@/services/cleanupPlan';
import { localDay, relativeDayLabel } from '@/utils/dates';
import { formatMoney } from '@/utils/format';

const SECTIONS: { kind: CleanupKind; title: string; hint: string }[] = [
  {
    kind: 'promotion',
    title: 'Parecen promociones',
    hint: 'Marca las que quieras eliminar. No se podrán recuperar.',
  },
  {
    kind: 'doubtful',
    title: 'No confirman una operación',
    hint: 'Marca solo las que no sean tuyas para eliminarlas.',
  },
  {
    kind: 'card_payment',
    title: 'Pagos de tarjeta de crédito',
    hint: 'Dejarán de contar como gasto, porque las compras ya se contaron.',
  },
  {
    kind: 'concept',
    title: 'Conceptos más claros',
    hint: 'El texto del aviso se conserva dentro de cada movimiento.',
  },
];

const deletes = (proposal: CleanupProposal) => proposal.note === null;

type Row =
  | { key: string; section: (typeof SECTIONS)[number]; items: CleanupProposal[] }
  | { key: string; proposal: CleanupProposal };

export default function CleanupScreen() {
  const router = useRouter();
  const [proposals, setProposals] = useState<CleanupProposal[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const plan = planCleanup(await transactionsApi.getEverything({ legacyAuto: 1 }));
      setProposals(plan);
      // Eliminar nunca viene marcado: lo decide el usuario uno por uno
      setSelected(new Set(plan.filter((p) => !deletes(p)).map((p) => p.tx.id)));
      setError(null);
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo<Row[]>(
    () =>
      SECTIONS.flatMap((section): Row[] => {
        const items = (proposals ?? []).filter((p) => p.kind === section.kind);
        if (items.length === 0) return [];
        return [
          { key: section.kind, section, items },
          ...items.map((proposal) => ({ key: proposal.tx.id, proposal })),
        ];
      }),
    [proposals]
  );

  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(selected);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    setSelected(next);
  };

  const chosen = (proposals ?? []).filter((p) => selected.has(p.tx.id));
  const toDelete = chosen.filter(deletes);
  const toUpdate = chosen.filter((p) => !deletes(p));

  const apply = async () => {
    setBusy(true);
    try {
      for (let i = 0; i < toUpdate.length; i += 200) {
        await transactionsApi.cleanup(
          toUpdate.slice(i, i + 200).map(({ tx, note, merchant, kind }) => ({
            id: tx.id,
            note: note!,
            merchant,
            ...(kind === 'card_payment' && { type: 'pago_tarjeta' as const }),
          }))
        );
      }
      for (const { tx } of toDelete) await transactionsApi.delete(tx.id);
      Alert.alert('Listo', 'Se aplicaron los cambios que marcaste.');
    } catch (err) {
      Alert.alert('Quedaron cambios sin aplicar', getApiErrorMessage(err));
    } finally {
      await load();
      setBusy(false);
    }
  };

  const confirm = () =>
    Alert.alert(
      '¿Aplicar los cambios?',
      [
        toUpdate.length > 0 && `Se actualizan ${toUpdate.length}.`,
        toDelete.length > 0 && `Se eliminan ${toDelete.length} para siempre.`,
      ]
        .filter(Boolean)
        .join(' '),
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Aplicar', style: toDelete.length > 0 ? 'destructive' : 'default', onPress: apply },
      ]
    );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader title="Limpiar movimientos" onBack={() => router.back()} />
      {error ? (
        <View style={styles.content}>
          <Notice tone="error">{error}</Notice>
          <Button title="Reintentar" kind="secondary" onPress={load} />
        </View>
      ) : !proposals ? (
        <ActivityIndicator size="large" color={ThemeTokens.brandFill} style={{ marginTop: 40 }} />
      ) : proposals.length === 0 ? (
        <Text style={styles.empty}>No hay movimientos por limpiar.</Text>
      ) : (
        <>
          <FlatList
            data={rows}
            keyExtractor={(row) => row.key}
            contentContainerStyle={styles.content}
            ListHeaderComponent={
              <Text style={styles.intro}>
                Son pagos automáticos guardados antes de esta versión. Nada cambia hasta que lo
                confirmes con el botón de abajo.
              </Text>
            }
            renderItem={({ item: row }) => {
              if ('section' in row) {
                const ids = row.items.map((item) => item.tx.id);
                const all = ids.every((id) => selected.has(id));
                return (
                  <View style={styles.section}>
                    <View style={styles.sectionTop}>
                      <Text style={styles.sectionTitle}>
                        {row.section.title} ({ids.length})
                      </Text>
                      <Pressable onPress={() => toggle(ids, !all)} hitSlop={8}>
                        <Text style={styles.link}>{all ? 'Ninguno' : 'Todos'}</Text>
                      </Pressable>
                    </View>
                    <Text style={styles.hint}>{row.section.hint}</Text>
                  </View>
                );
              }
              const { proposal } = row;
              const on = selected.has(proposal.tx.id);
              return (
                <Pressable
                  style={styles.item}
                  onPress={() => toggle([proposal.tx.id], !on)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                >
                  <View
                    style={[styles.box, on && (deletes(proposal) ? styles.boxDelete : styles.boxOn)]}
                  >
                    {on && (
                      <SymbolView
                        name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                        size={14}
                        tintColor={ThemeTokens.textPrimary}
                      />
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.meta}>
                      {formatMoney(proposal.tx.amount)} ·{' '}
                      {relativeDayLabel(localDay(new Date(proposal.tx.date)))}
                    </Text>
                    <Text style={proposal.note ? styles.before : styles.after}>
                      {proposal.tx.note}
                    </Text>
                    {proposal.note && <Text style={styles.after}>{proposal.note}</Text>}
                  </View>
                </Pressable>
              );
            }}
          />
          <View style={styles.footer}>
            <Button
              title={
                toDelete.length > 0
                  ? `Actualizar ${toUpdate.length} y eliminar ${toDelete.length}`
                  : `Actualizar ${toUpdate.length}`
              }
              onPress={confirm}
              loading={busy}
              disabled={chosen.length === 0}
            />
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: ThemeTokens.background },
  content: { paddingHorizontal: 20, paddingBottom: 24 },
  intro: { fontSize: 13, lineHeight: 19, color: ThemeTokens.textSecondary },
  empty: { textAlign: 'center', marginTop: 60, fontSize: 15, color: ThemeTokens.textSecondary },
  section: { marginTop: 24, marginBottom: 10 },
  sectionTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: ThemeTokens.textPrimary },
  hint: { fontSize: 12.5, lineHeight: 18, color: ThemeTokens.textTertiary, marginTop: 4 },
  link: { fontSize: 14, fontWeight: '600', color: ThemeTokens.brandText },
  item: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: ThemeTokens.surface,
    borderRadius: Radii.input,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    padding: 14,
    marginBottom: 8,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: Radii.sm,
    borderWidth: 2,
    borderColor: ThemeTokens.borderDashed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: ThemeTokens.brandFill, borderColor: ThemeTokens.brandFill },
  boxDelete: { backgroundColor: ThemeTokens.expenseFill, borderColor: ThemeTokens.expenseFill },
  meta: { fontSize: 12, fontWeight: '600', color: ThemeTokens.textSecondary, marginBottom: 4 },
  before: { fontSize: 12.5, lineHeight: 18, color: ThemeTokens.textTertiary, marginBottom: 4 },
  after: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: ThemeTokens.textPrimary },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
    borderTopWidth: 1,
    borderTopColor: ThemeTokens.borderSubtle,
  },
});
