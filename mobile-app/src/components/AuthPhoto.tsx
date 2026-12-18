import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ImageStyle,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { AppPalette } from '../constants/theme';
import { getSessionTokenSync, resolveMediaUrl } from '../utils/api';

interface AuthPhotoProps {
  uri?: string | null;
  palette: AppPalette;
  style?: StyleProp<ImageStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  placeholderLabel?: string;
}

export const AuthPhoto: React.FC<AuthPhotoProps> = ({
  uri,
  palette,
  style,
  containerStyle,
}) => {
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const resolved = resolveMediaUrl(uri);
  const token = getSessionTokenSync();

  if (!resolved || failed) {
    return (
      <View
        style={[
          styles.fallback,
          {
            backgroundColor: palette.canvasSoft,
            borderColor: palette.line,
          },
          containerStyle,
        ]}
      >
        <Ionicons name="image-outline" size={26} color={palette.muted} />
      </View>
    );
  }

  const isLocal = /^(file:|content:|data:)/i.test(resolved);

  return (
    <View style={[styles.wrap, containerStyle]}>
      <Image
        source={
          !isLocal && token
            ? { uri: resolved, headers: { Authorization: `Bearer ${token}` } }
            : { uri: resolved }
        }
        style={[styles.img, style]}
        resizeMode="cover"
        onLoadStart={() => {
          setLoading(true);
          setFailed(false);
        }}
        onLoadEnd={() => setLoading(false)}
        onError={() => {
          setLoading(false);
          setFailed(true);
        }}
      />
      {loading ? (
        <View style={styles.loaderOverlay}>
          <ActivityIndicator size="small" color={palette.primary} />
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    position: 'relative',
  },
  img: {
    width: '100%',
    height: '100%',
  },
  loaderOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.08)',
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
  },
});
