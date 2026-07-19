import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { Button } from '@/components/ui';
import { hasSeenOnboarding, markOnboardingSeen } from '@/utils/onboarding';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const SLIDES = [
  {
    icon: 'calendar' as const,
    title: 'Randevunu Kolayca Al',
    description: 'Favori kuaför ve güzellik merkezlerinden dakikalar içinde randevu oluştur.',
    gradient: ['#0c8a5c', '#0a6b49'] as const,
  },
  {
    icon: 'map-pin' as const,
    title: 'Yakınındaki İşletmeleri Keşfet',
    description: 'Haritada veya listede arama yap, puanları incele, sana en yakın olanı seç.',
    gradient: ['#1fb877', '#0c8a5c'] as const,
  },
  {
    icon: 'clock' as const,
    title: 'Zaman Kazandır, Hayatı Yaşa',
    description: 'Hatırlatmalar ve anlık bildirimlerle randevularını asla kaçırma.',
    gradient: ['#14a06a', '#0a6b49'] as const,
  },
];

export default function WelcomeScreen() {
  const { allowBack } = useLocalSearchParams<{ allowBack?: string }>();
  const scrollRef = useRef<Animated.ScrollView>(null);
  const [page, setPage] = useState(0);
  const scrollX = useSharedValue(0);

  useEffect(() => {
    if (allowBack === '1') return;

    void (async () => {
      const seen = await hasSeenOnboarding();
      if (seen) {
        router.replace('/(auth)/login');
      }
    })();
  }, [allowBack]);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollX.value = e.contentOffset.x;
    },
  });

  const onMomentumEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
    setPage(index);
  }, []);

  const handleGetStarted = async () => {
    await markOnboardingSeen();
    router.push({ pathname: '/(auth)/register', params: { fromWelcome: '1' } });
  };

  const handleLogin = async () => {
    await markOnboardingSeen();
    router.push({ pathname: '/(auth)/login', params: { fromWelcome: '1' } });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.sliderWrap}>
      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        onMomentumScrollEnd={onMomentumEnd}
        bounces={false}
      >
        {SLIDES.map((slide, index) => (
          <View key={index} style={styles.slide}>
            <LinearGradient
              colors={[...slide.gradient]}
              style={styles.heroGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
            >
              <View style={styles.iconCircle}>
                <Feather name={slide.icon} size={48} color={colors.white} />
              </View>
            </LinearGradient>
            <Text style={styles.slideTitle}>{slide.title}</Text>
            <Text style={styles.slideDesc}>{slide.description}</Text>
          </View>
        ))}
      </Animated.ScrollView>
      </View>

      <View style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((_, i) => (
            <View key={i} style={[styles.dot, page === i && styles.dotActive]} />
          ))}
        </View>
        <Button title="Giriş Yap" onPress={handleLogin} fullWidth />
        <Pressable onPress={handleGetStarted} style={styles.registerLink}>
          <Text style={styles.registerText}>
            Hesabın yok mu? <Text style={styles.registerBold}>Hesap Oluştur</Text>
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  sliderWrap: { flex: 1 },
  slide: {
    width: SCREEN_WIDTH,
    flexGrow: 1,
    paddingHorizontal: spacing[6],
    paddingTop: spacing[8],
    alignItems: 'center',
  },
  heroGradient: {
    width: SCREEN_WIDTH - spacing[8],
    height: 280,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[6],
  },
  iconCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slideTitle: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: spacing[3],
  },
  slideDesc: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 24,
    paddingHorizontal: spacing[2],
  },
  footer: {
    paddingHorizontal: spacing[6],
    paddingBottom: spacing[6],
    gap: spacing[3],
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing[2],
    marginBottom: spacing[2],
  },
  dot: {
    height: 8,
    width: 8,
    borderRadius: 4,
    backgroundColor: colors.border,
  },
  dotActive: { backgroundColor: colors.primary },
  registerLink: { alignItems: 'center', paddingVertical: spacing[2] },
  registerText: { fontSize: fontSize.sm, color: colors.textSecondary },
  registerBold: { color: colors.primary, fontWeight: fontWeight.semibold },
});
