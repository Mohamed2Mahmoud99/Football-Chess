import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ActivityIndicator,
  Platform,
  BackHandler,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import gameHtml from '@/constants/gameHtml';

const BG = '#0a0a0a';
const AMBER = '#c8922a';

export default function GameScreen() {
  const [loading, setLoading] = useState(true);
  const webViewRef = useRef<WebView>(null);
  const insets = useSafeAreaInsets();

  // Android back button — return to home
  const handleAndroidBack = useCallback(() => {
    router.back();
    return true;
  }, []);

  useEffect(() => {
    if (Platform.OS === 'android') {
      const sub = BackHandler.addEventListener('hardwareBackPress', handleAndroidBack);
      return () => sub.remove();
    }
  }, [handleAndroidBack]);

  return (
    <View style={styles.container}>
      <StatusBar style="light" hidden />

      <WebView
        ref={webViewRef}
        source={{ html: gameHtml, baseUrl: 'https://chessfootball.app' }}
        style={styles.webview}
        onLoadStart={() => setLoading(true)}
        onLoadEnd={() => setLoading(false)}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
      />

      {loading && (
        <View style={styles.loader}>
          <ActivityIndicator size="large" color={AMBER} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  webview: { flex: 1, backgroundColor: BG },
  loader: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
