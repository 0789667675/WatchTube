import { useRef, useState, type ComponentRef } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuthSession } from '@/auth/AuthProvider';
import { ActionButton, ErrorState, LoadingState } from '@/components/ViewerStates';
import { useI18n } from '@/i18n';
import { colors } from '@/theme';
import { formatChannelHandle } from '@/utils/format';

type AuthTab = 'signin' | 'register';

export default function AccountScreen() {
  const router = useRouter();
  const { t, locale, setLocale, availableLocales } = useI18n();
  const {
    user,
    isCheckingSession,
    sessionError,
    refreshSession,
    signIn,
    register,
    requestEmailVerification,
    createChannel,
    signOut,
  } = useAuthSession();

  const [authTab, setAuthTab] = useState<AuthTab>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [channelName, setChannelName] = useState('');
  const [channelHandle, setChannelHandle] = useState('');
  const [channelDescription, setChannelDescription] = useState('');
  const [channelError, setChannelError] = useState<string | null>(null);
  const [isCreatingChannel, setIsCreatingChannel] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [isRequestingVerification, setIsRequestingVerification] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const passwordInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmPasswordInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const handleInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const descriptionInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const submitAuth = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setFormError(t('account.emailPasswordRequired'));
      return;
    }
    if (authTab === 'register') {
      if (password.length < 8) {
        setFormError(t('account.passwordTooShort'));
        return;
      }
      if (password !== confirmPassword) {
        setFormError(t('account.passwordMismatch'));
        return;
      }
    }

    setFormError(null);
    setIsSubmitting(true);
    try {
      if (authTab === 'signin') {
        await signIn(trimmedEmail, password);
      } else {
        await register(trimmedEmail, password);
      }
      setPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : t('account.authFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitCreateChannel = async () => {
    const trimmedName = channelName.trim();
    const trimmedHandle = channelHandle.trim();
    if (!trimmedName || !trimmedHandle) {
      setChannelError(t('account.channelFieldsRequired'));
      return;
    }
    const normalizedHandle = trimmedHandle.startsWith('@') ? trimmedHandle : `@${trimmedHandle}`;
    if (!/^@[a-zA-Z0-9_]{1,30}$/.test(normalizedHandle)) {
      setChannelError(t('account.channelHandleInvalid'));
      return;
    }
    setChannelError(null);
    setIsCreatingChannel(true);
    try {
      await createChannel({
        name: trimmedName,
        handle: normalizedHandle,
        description: channelDescription.trim() || undefined,
      });
      setShowCreateChannel(false);
      setChannelName('');
      setChannelHandle('');
      setChannelDescription('');
    } catch (err: unknown) {
      setChannelError(err instanceof Error ? err.message : t('account.creatingChannelFailed'));
    } finally {
      setIsCreatingChannel(false);
    }
  };

  const logout = async () => {
    setFormError(null);
    setIsSigningOut(true);
    try {
      await signOut();
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : t('account.signOutFailed'),
      );
    } finally {
      setIsSigningOut(false);
    }
  };

  const requestVerification = async () => {
    setVerificationMessage(null);
    setVerificationError(null);
    setIsRequestingVerification(true);
    try {
      const response = await requestEmailVerification();
      setVerificationMessage(response.alreadyVerified
        ? t('account.verificationAlready')
        : response.message ?? t('account.verificationSent'));
    } catch (err: unknown) {
      setVerificationError(err instanceof Error ? err.message : t('account.verificationUnavailable'));
    } finally {
      setIsRequestingVerification(false);
    }
  };

  const channels = user?.channels ?? [];
  const primaryChannel = channels[0];

  return (
    <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={isCheckingSession && Boolean(user)}
              onRefresh={() => void refreshSession()}
              tintColor={colors.accent}
            />
          }
        >
          <View style={styles.inner}>
            <Text style={styles.heading}>{t('account.heading')}</Text>
            <Text style={styles.subtitle}>{t('account.subtitle')}</Text>

            <View style={styles.languageCard}>
              <Text style={styles.sectionTitle}>{t('account.languageTitle')}</Text>
              <Text style={styles.mutedText}>{t('account.languageDescription')}</Text>
              <View style={styles.languageRow}>
                {availableLocales.map((option) => (
                  <Pressable
                    key={option.code}
                    accessibilityRole="button"
                    accessibilityState={{ selected: locale === option.code }}
                    onPress={() => setLocale(option.code)}
                    style={[styles.languagePill, locale === option.code && styles.languagePillSelected]}
                  >
                    <Text style={[styles.languageText, locale === option.code && styles.languageTextSelected]}>
                      {option.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {isCheckingSession && !user ? (
              <LoadingState label={t('account.checkingSession')} />
            ) : user ? (
              <View style={styles.container}>
                <View style={styles.card}>
                  <View style={styles.cardHeader}>
                    <Text style={styles.status}>{t('account.signedIn')}</Text>
                    {user.role && user.role !== 'USER' ? (
                      <View style={styles.roleBadge}>
                        <Text style={styles.roleText}>{user.role}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.email}>{user.email}</Text>
                  <ActionButton
                    title={isRequestingVerification ? t('account.requestingVerification') : t('account.requestVerification')}
                    onPress={() => void requestVerification()}
                    disabled={isRequestingVerification}
                    secondary
                  />
                  {verificationError ? <Text accessibilityRole="alert" style={styles.error}>{verificationError}</Text> : null}
                  {verificationMessage ? <Text accessibilityRole="status" style={styles.mutedText}>{verificationMessage}</Text> : null}
                  {formError ? <Text style={styles.error}>{formError}</Text> : null}
                  <ActionButton
                    title={isSigningOut ? t('account.signingOut') : t('common.signOut')}
                    onPress={() => void logout()}
                    disabled={isSigningOut}
                    secondary
                  />
                </View>

                {primaryChannel ? (
                  <View style={styles.card}>
                    <Text style={styles.sectionTitle}>{t('account.yourChannel')}</Text>
                    <View style={styles.channelRow}>
                      {primaryChannel.avatarUrl && !avatarFailed ? (
                        <Image
                          source={{ uri: primaryChannel.avatarUrl }}
                          style={styles.avatarImage}
                          onError={() => setAvatarFailed(true)}
                        />
                      ) : (
                        <View style={styles.avatar}>
                          <Text style={styles.avatarLetter}>
                            {primaryChannel.name.charAt(0).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View style={styles.channelMeta}>
                        <Text style={styles.channelName}>{primaryChannel.name}</Text>
                        <Text style={styles.channelHandle}>
                          {formatChannelHandle(primaryChannel.handle)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.channelActions}>
                      <ActionButton
                        title={t('account.openStudio')}
                        onPress={() => router.push('/studio')}
                      />
                      <ActionButton
                        title={t('account.viewPublicChannel')}
                        onPress={() => router.push({
                          pathname: '/channel/[handle]',
                          params: { handle: formatChannelHandle(primaryChannel.handle) },
                        })}
                        secondary
                      />
                    </View>
                  </View>
                ) : (
                  <View style={styles.card}>
                    <Text style={styles.sectionTitle}>{t('account.creatorChannel')}</Text>
                    <Text style={styles.mutedText}>{t('account.noChannelMessage')}</Text>
                    {showCreateChannel ? (
                      <View style={styles.formGap}>
                        <TextInput
                          accessibilityLabel={t('account.channelName')}
                          value={channelName}
                          onChangeText={setChannelName}
                          placeholder={t('account.channelNamePlaceholder')}
                          placeholderTextColor={colors.muted}
                          maxLength={80}
                          returnKeyType="next"
                          onSubmitEditing={() => handleInputRef.current?.focus()}
                          style={styles.input}
                        />
                        <TextInput
                          ref={handleInputRef}
                          accessibilityLabel={t('account.channelHandle')}
                          value={channelHandle}
                          onChangeText={setChannelHandle}
                          placeholder={t('account.channelHandlePlaceholder')}
                          placeholderTextColor={colors.muted}
                          autoCapitalize="none"
                          autoCorrect={false}
                          maxLength={31}
                          returnKeyType="next"
                          onSubmitEditing={() => descriptionInputRef.current?.focus()}
                          style={styles.input}
                        />
                        <Text style={styles.hint}>{t('account.channelHandleHint')}</Text>
                        <TextInput
                          ref={descriptionInputRef}
                          accessibilityLabel={t('account.channelDescription')}
                          value={channelDescription}
                          onChangeText={setChannelDescription}
                          placeholder={t('account.channelDescriptionPlaceholder')}
                          placeholderTextColor={colors.muted}
                          maxLength={1000}
                          multiline
                          style={[styles.input, styles.multiline]}
                        />
                        {channelError ? <Text style={styles.error}>{channelError}</Text> : null}
                        <ActionButton
                          title={isCreatingChannel ? t('account.creating') : t('account.createChannel')}
                          onPress={() => void submitCreateChannel()}
                          disabled={isCreatingChannel}
                        />
                        <ActionButton
                          title={t('common.cancel')}
                          onPress={() => {
                            setShowCreateChannel(false);
                            setChannelError(null);
                          }}
                          disabled={isCreatingChannel}
                          secondary
                        />
                      </View>
                    ) : (
                      <ActionButton
                        title={t('account.createChannel')}
                        onPress={() => {
                          setChannelError(null);
                          setShowCreateChannel(true);
                        }}
                      />
                    )}
                  </View>
                )}
              </View>
            ) : (
              <View style={styles.card}>
                <View style={styles.tabRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: authTab === 'signin' }}
                    onPress={() => {
                      setAuthTab('signin');
                      setFormError(null);
                      setConfirmPassword('');
                    }}
                    style={[styles.tab, authTab === 'signin' && styles.tabSelected]}
                  >
                    <Text style={[styles.tabText, authTab === 'signin' && styles.tabTextSelected]}>
                      {t('common.signIn')}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: authTab === 'register' }}
                    onPress={() => {
                      setAuthTab('register');
                      setFormError(null);
                    }}
                    style={[styles.tab, authTab === 'register' && styles.tabSelected]}
                  >
                    <Text style={[styles.tabText, authTab === 'register' && styles.tabTextSelected]}>
                      {t('common.createAccount')}
                    </Text>
                  </Pressable>
                </View>

                <TextInput
                  accessibilityLabel={t('common.email')}
                  value={email}
                  onChangeText={setEmail}
                  autoComplete="email"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="emailAddress"
                  placeholder={t('common.email')}
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  returnKeyType="next"
                  onSubmitEditing={() => passwordInputRef.current?.focus()}
                />
                <TextInput
                  ref={passwordInputRef}
                  accessibilityLabel={t('common.password')}
                  value={password}
                  onChangeText={setPassword}
                  autoComplete={authTab === 'signin' ? 'current-password' : 'new-password'}
                  textContentType={authTab === 'signin' ? 'password' : 'newPassword'}
                  secureTextEntry
                  placeholder={authTab === 'signin'
                    ? t('common.password')
                    : `${t('common.password')} (min. 8)`}
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  returnKeyType={authTab === 'signin' ? 'go' : 'next'}
                  onSubmitEditing={() => {
                    if (authTab === 'signin') {
                      void submitAuth();
                    } else {
                      confirmPasswordInputRef.current?.focus();
                    }
                  }}
                />
                {authTab === 'register' ? (
                  <TextInput
                    ref={confirmPasswordInputRef}
                    accessibilityLabel={t('common.confirmPassword')}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry
                    placeholder={t('common.confirmPassword')}
                    placeholderTextColor={colors.muted}
                    style={styles.input}
                    returnKeyType="go"
                    onSubmitEditing={() => void submitAuth()}
                  />
                ) : null}

                <ActionButton
                  title={isSubmitting
                    ? t('common.pleaseWait')
                    : authTab === 'signin'
                      ? t('common.signIn')
                      : t('common.createAccount')}
                  onPress={() => void submitAuth()}
                  disabled={isSubmitting}
                />
                {authTab === 'signin' ? (
                  <ActionButton
                    title={t('common.forgotPassword')}
                    onPress={() => router.push('/auth/reset-password')}
                    secondary
                  />
                ) : null}
                {formError ? <Text style={styles.error}>{formError}</Text> : null}
                {sessionError ? (
                  <ErrorState message={sessionError} onRetry={() => void refreshSession()} />
                ) : null}
                <Text style={styles.note}>{t('account.passwordNote')}</Text>
              </View>
            )}

            {sessionError && user ? (
              <ErrorState message={sessionError} onRetry={() => void refreshSession()} />
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, padding: 20, paddingBottom: 36 },
  inner: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  heading: { color: colors.text, fontSize: 26, fontWeight: '800', marginTop: 12 },
  subtitle: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 6, marginBottom: 20 },
  container: { gap: 16 },
  card: { gap: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 18 },
  languageCard: { gap: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 16, marginBottom: 16 },
  languageRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  languagePill: { minHeight: 40, justifyContent: 'center', borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised, paddingHorizontal: 16 },
  languagePillSelected: { borderColor: colors.accent, backgroundColor: colors.accentMuted },
  languageText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  languageTextSelected: { color: colors.text, fontWeight: '700' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  status: { color: colors.success, fontSize: 16, fontWeight: '700' },
  roleBadge: { backgroundColor: colors.accentMuted, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  roleText: { color: colors.accent, fontSize: 11, fontWeight: '700' },
  email: { color: colors.text, fontSize: 15 },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  mutedText: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  hint: { color: colors.muted, fontSize: 12, marginTop: -4 },
  channelRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  avatarImage: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceRaised },
  avatarLetter: { color: colors.onAccent, fontSize: 18, fontWeight: '800' },
  channelMeta: { flex: 1 },
  channelName: { color: colors.text, fontSize: 15, fontWeight: '700' },
  channelHandle: { color: colors.muted, fontSize: 13, marginTop: 2 },
  channelActions: { gap: 8, marginTop: 4 },
  formGap: { gap: 10, marginTop: 6 },
  tabRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.surfaceRaised },
  tabSelected: { backgroundColor: colors.accentMuted, borderWidth: 1, borderColor: colors.accent },
  tabText: { color: colors.muted, fontWeight: '600', fontSize: 14 },
  tabTextSelected: { color: colors.text, fontWeight: '700' },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    color: colors.text,
    fontSize: 15,
    paddingHorizontal: 14,
  },
  multiline: { minHeight: 80, paddingVertical: 10, textAlignVertical: 'top' },
  error: { color: colors.danger, fontSize: 13, lineHeight: 19 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
});
