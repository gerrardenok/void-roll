import { gameDevice } from '@void-roll/game-native';
import { MAX_NICKNAME_LENGTH, nicknameSchema } from '@void-roll/api-contract';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../api/client';
import { Button } from '../components/Button';
import { BrandIcon } from '../components/Icon';
import { LanguagePicker } from '../components/LanguagePicker';
import { Heading } from '../components/layout';
import { T } from '../components/T';
import { TextField } from '../components/TextField';
import { accountProvider, signInAs, signOut } from '../game/flow';
import { useTranslation } from '../i18n/translate';
import { useProfile } from '../state/profile';
import { showToast, useSession } from '../state/session';
import type { AccountProvider } from '../state/types';
import { sp } from '../theme/metrics';
import { useColors } from '../theme/useColors';
import { nicknameIdeas, variantsOf } from './nicknames';

const ACCOUNT_NAMES: Record<AccountProvider, string> = {
  gameCenter: 'Game Center',
  playGames: 'Google Play Games',
};

/** unknown: the server is not reachable, the nickname is claimed later. */
type Status = 'empty' | 'checking' | 'free' | 'taken' | 'unknown';
const CHECK_DELAY_MS = 350;

function useNicknameStatus(nickname: string): Status {
  const playerId = useProfile((s) => s.playerId);
  const [checked, setChecked] = useState<{ nickname: string; status: Status } | null>(null);
  const valid = nicknameSchema.safeParse(nickname).success;
  useEffect(() => {
    if (!valid) return undefined;
    let current = true;
    const report = (status: Status): void => {
      if (current) setChecked({ nickname, status });
    };
    const timer = setTimeout(() => {
      api
        .checkNickname({ playerId, nickname })
        .then(({ available }) => report(available ? 'free' : 'taken'))
        .catch(() => report('unknown'));
    }, CHECK_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [nickname, playerId, valid]);
  if (!valid) return 'empty';
  return checked?.nickname === nickname ? checked.status : 'checking';
}

/** Suggestions are random, so they are made once per nickname: they must not change under the finger. */
function useSuggestions(nickname: string, status: Status): string[] {
  const [ideas] = useState(nicknameIdeas);
  const [variants, setVariants] = useState<{ of: string; list: string[] }>({ of: '', list: [] });
  if (status === 'taken' && variants.of !== nickname) {
    setVariants({ of: nickname, list: variantsOf(nickname) });
  }
  if (status === 'empty') return ideas;
  return status === 'taken' ? variants.list : [];
}

export function WhoScreen() {
  const account = useProfile((s) => s.account);
  const lost = useSession((s) => s.nicknameLost);
  return (
    <View>
      <LanguagePicker />
      {account && !lost ? <AccountNickname account={account} /> : <OwnNickname />}
    </View>
  );
}

function AccountNickname({ account }: { account: AccountProvider }) {
  const { t } = useTranslation();
  const nickname = useProfile((s) => s.nickname);
  return (
    <View style={styles.column}>
      <T bold size={30} numberOfLines={1}>
        {nickname}
      </T>
      <T dim>{t('who.fromAccount', ACCOUNT_NAMES[account])}</T>
      <Button
        kind="primary"
        title={t('common.continue')}
        onPress={() => signInAs(nickname, account)}
      />
      <Button title={t('who.signOut')} effect="back" onPress={signOut} />
    </View>
  );
}

function OwnNickname() {
  const { t } = useTranslation();
  const { hot } = useColors();
  const saved = useProfile((s) => s.nickname);
  const [text, setText] = useState(saved);
  const nickname = text.trim();
  const status = useNicknameStatus(nickname);
  const suggestions = useSuggestions(nickname, status);
  const ready = status === 'free' || status === 'unknown';
  const messages: Record<Status, string> = {
    empty: t('who.takeOne'),
    checking: t('who.checking'),
    free: t('who.free'),
    taken: t('who.taken', nickname),
    unknown: '',
  };
  const submit = (): void => {
    if (ready) signInAs(nickname, null);
  };
  return (
    <View>
      <Heading>{t('who.nickname')}</Heading>
      <TextField
        value={text}
        onChangeText={setText}
        onSubmitEditing={submit}
        maxLength={MAX_NICKNAME_LENGTH}
        placeholder={t('who.pick')}
        accessibilityLabel={t('who.nickname')}
        returnKeyType="go"
        testID="nickname"
      />
      <T
        size={13}
        bold={status === 'taken'}
        color={status === 'taken' ? hot : undefined}
        accessibilityLiveRegion="polite"
        style={styles.message}
      >
        {messages[status]}
      </T>
      {suggestions.length > 0 && (
        <View style={styles.suggestions}>
          {suggestions.map((name) => (
            <Button
              key={name}
              size={13}
              title={name}
              testID="nickname-idea"
              onPress={() => setText(name)}
            />
          ))}
        </View>
      )}
      <Button
        kind="primary"
        size={17}
        title={t('common.continue')}
        disabled={!ready}
        testID="nickname-continue"
        onPress={submit}
        style={styles.submit}
      />
      <AccountButton />
      <T size={13} dim style={styles.message}>
        {t('who.privacy')}
      </T>
    </View>
  );
}

function AccountButton() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const provider = accountProvider();
  if (!provider) return null;
  const name = ACCOUNT_NAMES[provider];
  const signIn = async (): Promise<void> => {
    setBusy(true);
    try {
      const alias = (await gameDevice.signInToGameAccount()).trim().slice(0, MAX_NICKNAME_LENGTH);
      const { playerId } = useProfile.getState();
      const { available } = await api
        .checkNickname({ playerId, nickname: alias })
        .catch(() => ({ available: true }));
      signInAs(available ? alias : (variantsOf(alias)[0] ?? alias), provider);
    } catch {
      showToast(t('who.accountFailed', name));
      setBusy(false);
    }
  };
  return (
    <>
      <Heading>{t('who.orAccount')}</Heading>
      <Button label={name} disabled={busy} onPress={() => void signIn()} style={styles.account}>
        <BrandIcon name={provider === 'gameCenter' ? 'apple' : 'googlePlay'} />
        <T bold>{name}</T>
      </Button>
    </>
  );
}

const styles = StyleSheet.create({
  column: { gap: sp(8) },
  message: { marginTop: sp(8), minHeight: sp(18) },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: sp(6), marginTop: sp(8) },
  submit: { marginTop: sp(12), minHeight: sp(54) },
  account: { justifyContent: 'flex-start', minHeight: sp(54), paddingHorizontal: sp(14) },
});
