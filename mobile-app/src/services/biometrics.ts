import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

const BIOMETRICS_ENABLED_KEY = 'wilaya_mobile_biometrics_enabled_v1';
const BIOMETRICS_POLICY_KEY = 'wilaya_mobile_biometrics_policy_v1';

export type BiometricKind = 'face' | 'fingerprint' | 'generic';

export async function getBiometricAvailability(): Promise<{
  available: boolean;
  kind: BiometricKind;
}> {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) return { available: false, kind: 'generic' };
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    if (!enrolled) return { available: false, kind: 'generic' };
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    const kind: BiometricKind = types.includes(
      LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION
    )
      ? 'face'
      : types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)
        ? 'fingerprint'
        : 'generic';
    return { available: true, kind };
  } catch {
    return { available: false, kind: 'generic' };
  }
}

export async function getBiometricPreference(): Promise<boolean> {
  try {
    const value = await SecureStore.getItemAsync(BIOMETRICS_ENABLED_KEY);
    return value === '1';
  } catch {
    return false;
  }
}

export async function setBiometricPreference(enabled: boolean): Promise<void> {
  try {
    if (enabled) {
      await SecureStore.setItemAsync(BIOMETRICS_ENABLED_KEY, '1');
    } else {
      await SecureStore.deleteItemAsync(BIOMETRICS_ENABLED_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export async function getBiometricPolicyAllowed(): Promise<boolean> {
  try {
    const value = await SecureStore.getItemAsync(BIOMETRICS_POLICY_KEY);
    return value !== '0';
  } catch {
    return true;
  }
}

export async function setBiometricPolicyAllowed(allowed: boolean): Promise<void> {
  try {
    await SecureStore.setItemAsync(BIOMETRICS_POLICY_KEY, allowed ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export async function authenticateWithBiometrics(options: {
  promptMessage: string;
  cancelLabel: string;
  fallbackLabel: string;
}): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: options.promptMessage,
      cancelLabel: options.cancelLabel,
      fallbackLabel: options.fallbackLabel,
      disableDeviceFallback: false,
    });
    return result.success;
  } catch {
    return false;
  }
}
