import { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Easing,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, fontWeight } from '@/constants/theme';

interface RandvySplashAnimationProps {
  onFinish?: () => void;
}

const LETTERS = ['r', 'a', 'n', 'd', 'v', 'y'] as const;
const { width: SCREEN_WIDTH } = Dimensions.get('window');
const STAGE_SCALE = SCREEN_WIDTH < 360 ? 0.9 : 1;
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);

export function RandvySplashAnimation({ onFinish }: RandvySplashAnimationProps) {
  const markOpacity = useRef(new Animated.Value(0)).current;
  const markX = useRef(new Animated.Value(92)).current;
  const markScale = useRef(new Animated.Value(0.72)).current;
  const markRotate = useRef(new Animated.Value(-8)).current;
  const wordOpacity = useRef(new Animated.Value(0)).current;
  const wordX = useRef(new Animated.Value(-42)).current;
  const letterValues = useRef(LETTERS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    let cancelled = false;
    let finishTimer: ReturnType<typeof setTimeout> | undefined;
    let animation: Animated.CompositeAnimation | undefined;

    AccessibilityInfo.isReduceMotionEnabled().then((reduceMotion) => {
      if (cancelled) return;

      if (reduceMotion) {
        markOpacity.setValue(1);
        markX.setValue(0);
        markScale.setValue(1);
        markRotate.setValue(0);
        wordOpacity.setValue(1);
        wordX.setValue(0);
        letterValues.forEach((value) => value.setValue(1));
        finishTimer = setTimeout(() => {
          if (!cancelled) onFinish?.();
        }, 650);
        return;
      }

      animation = Animated.parallel([
        Animated.sequence([
          Animated.delay(100),
          Animated.timing(markOpacity, {
            toValue: 1,
            duration: 120,
            easing: EASE_OUT,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.delay(100),
          Animated.timing(markScale, {
            toValue: 1.06,
            duration: 420,
            easing: EASE_OUT,
            useNativeDriver: true,
          }),
          Animated.timing(markScale, {
            toValue: 1,
            duration: 270,
            easing: EASE_OUT,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.delay(100),
          Animated.timing(markRotate, {
            toValue: 2,
            duration: 420,
            easing: EASE_OUT,
            useNativeDriver: true,
          }),
          Animated.timing(markRotate, {
            toValue: 0,
            duration: 270,
            easing: EASE_OUT,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.delay(1120),
          Animated.timing(markX, {
            toValue: 0,
            duration: 480,
            easing: EASE_OUT,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.delay(860),
          Animated.parallel([
            Animated.timing(wordOpacity, {
              toValue: 1,
              duration: 760,
              easing: EASE_OUT,
              useNativeDriver: true,
            }),
            Animated.timing(wordX, {
              toValue: 0,
              duration: 760,
              easing: EASE_OUT,
              useNativeDriver: true,
            }),
          ]),
        ]),
        ...letterValues.map((value, index) => Animated.sequence([
          Animated.delay(920 + index * 50),
          Animated.timing(value, {
            toValue: 1,
            duration: 560,
            easing: EASE_OUT,
            useNativeDriver: true,
          }),
        ])),
      ]);

      animation.start(({ finished }) => {
        if (!cancelled && finished) {
          finishTimer = setTimeout(() => {
            if (!cancelled) onFinish?.();
          }, 250);
        }
      });
    });

    return () => {
      cancelled = true;
      animation?.stop();
      if (finishTimer) clearTimeout(finishTimer);
    };
  }, [
    letterValues,
    markOpacity,
    markRotate,
    markScale,
    markX,
    onFinish,
    wordOpacity,
    wordX,
  ]);

  const rotate = markRotate.interpolate({
    inputRange: [-8, 2],
    outputRange: ['-8deg', '2deg'],
  });

  return (
    <View style={styles.container} accessibilityLabel="Randvy açılış animasyonu">
      <View style={[styles.stage, { transform: [{ scale: STAGE_SCALE }] }]}>
        <Animated.View
          style={[
            styles.mark,
            {
              opacity: markOpacity,
              transform: [
                { translateX: markX },
                { scale: markScale },
                { rotate },
              ],
            },
          ]}
        >
          <LinearGradient
            colors={['#0E8F68', '#0E8F68', '#085C44', '#085C44']}
            locations={[0, 0.5, 0.5, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.markGradient}
          >
            <Text style={styles.markLetter}>R</Text>
          </LinearGradient>
        </Animated.View>

        <View style={styles.wordMask} accessibilityLabel="randvy">
          <Animated.View
            style={[
              styles.wordmark,
              {
                opacity: wordOpacity,
                transform: [{ translateX: wordX }],
              },
            ]}
          >
            {LETTERS.map((letter, index) => {
              const value = letterValues[index];
              return (
                <Animated.Text
                  key={letter}
                  style={[
                    styles.letter,
                    index >= 4 && styles.accent,
                    {
                      opacity: value,
                      transform: [{
                        translateY: value.interpolate({
                          inputRange: [0, 1],
                          outputRange: [12, 0],
                        }),
                      }],
                    },
                  ]}
                >
                  {letter}
                </Animated.Text>
              );
            })}
          </Animated.View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  stage: {
    position: 'relative',
    width: 340,
    height: 230,
  },
  mark: {
    position: 'absolute',
    left: 26,
    top: 62,
    width: 104,
    height: 104,
    shadowColor: '#085C44',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.15,
    shadowRadius: 24,
    elevation: 8,
  },
  markGradient: {
    width: 104,
    height: 104,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markLetter: {
    color: colors.white,
    fontSize: 64,
    fontWeight: fontWeight.extrabold as any,
    includeFontPadding: false,
    lineHeight: 75,
  },
  wordMask: {
    position: 'absolute',
    left: 147,
    top: 89,
    width: 232,
    height: 68,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  wordmark: {
    flexDirection: 'row',
    alignItems: 'baseline',
    paddingRight: 18,
  },
  letter: {
    fontSize: 54,
    lineHeight: 58,
    fontWeight: fontWeight.extrabold as any,
    letterSpacing: -1.8,
    color: colors.textPrimary,
    includeFontPadding: false,
  },
  accent: {
    color: colors.primary,
  },
});
