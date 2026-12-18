import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export interface PickedFieldPhoto {
  uri: string;
  dataUrl: string;
  width: number;
  height: number;
  exifCoords?: { lat: number; lng: number } | null;
}

function dmsToDecimal(
  dms: unknown,
  ref: unknown
): number | null {
  if (typeof dms === 'number' && Number.isFinite(dms)) {
    const sign =
      typeof ref === 'string' && (ref.toUpperCase() === 'S' || ref.toUpperCase() === 'W')
        ? -1
        : 1;
    return Math.abs(dms) * sign;
  }
  if (Array.isArray(dms) && dms.length >= 2) {
    const d = Number(dms[0]) || 0;
    const m = Number(dms[1]) || 0;
    const s = Number(dms[2] ?? 0) || 0;
    const val = d + m / 60 + s / 3600;
    const sign =
      typeof ref === 'string' && (ref.toUpperCase() === 'S' || ref.toUpperCase() === 'W')
        ? -1
        : 1;
    return val * sign;
  }
  return null;
}

function extractExifCoords(
  exif?: Record<string, unknown> | null
): { lat: number; lng: number } | null {
  if (!exif) return null;
  const lat = dmsToDecimal(exif.GPSLatitude, exif.GPSLatitudeRef);
  const lng = dmsToDecimal(exif.GPSLongitude, exif.GPSLongitudeRef);
  if (
    lat === null ||
    lng === null ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    (lat === 0 && lng === 0)
  ) {
    return null;
  }
  return { lat, lng };
}

async function optimizePickedAsset(
  asset: ImagePicker.ImagePickerAsset
): Promise<PickedFieldPhoto> {
  const exifCoords = extractExifCoords(
    (asset.exif as Record<string, unknown> | undefined) ?? null
  );

  const actions: ImageManipulator.Action[] = [];
  if (asset.width && asset.width > 1280) {
    actions.push({ resize: { width: 1280 } });
  }

  const manipulated = await ImageManipulator.manipulateAsync(
    asset.uri,
    actions,
    {
      compress: 0.8,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    }
  );

  const base64 = manipulated.base64
    ? manipulated.base64
    : await FileSystem.readAsStringAsync(manipulated.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

  return {
    uri: manipulated.uri,
    dataUrl: `data:image/jpeg;base64,${base64}`,
    width: manipulated.width,
    height: manipulated.height,
    exifCoords,
  };
}

export async function capturePhotoFromCamera(): Promise<PickedFieldPhoto | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    throw new Error(
      'Permission caméra refusée. Autorisez l’accès à l’appareil photo dans les paramètres.'
    );
  }

  const res = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.9,
    exif: true,
  });

  if (res.canceled || !res.assets?.length) {
    return null;
  }

  return optimizePickedAsset(res.assets[0]);
}

export async function pickPhotoFromLibrary(): Promise<PickedFieldPhoto | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error(
      'Permission galerie refusée. Autorisez l’accès aux photos dans les paramètres.'
    );
  }

  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.9,
    exif: true,
  });

  if (res.canceled || !res.assets?.length) {
    return null;
  }

  return optimizePickedAsset(res.assets[0]);
}
