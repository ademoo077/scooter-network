import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppPalette } from '../constants/theme';
import { useI18n } from '../context/I18nContext';
import { NotificationRecord } from '../types/anomaly';

interface NotificationModalProps {
  visible: boolean;
  notifications: NotificationRecord[];
  unreadCount: number;
  palette: AppPalette;
  onClose: () => void;
  onMarkAllRead: () => void;
  onPressNotification: (n: NotificationRecord) => void;
}

export const NotificationModal: React.FC<NotificationModalProps> = ({
  visible,
  notifications,
  unreadCount,
  palette,
  onClose,
  onMarkAllRead,
  onPressNotification,
}) => {
  const { isAr, t } = useI18n();

  const severityColor = (sev: NotificationRecord['severity']) => {
    if (sev === 'urgent') return palette.ruby;
    if (sev === 'warning') return palette.amber;
    if (sev === 'success') return palette.emerald;
    return palette.sky;
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.root, { backgroundColor: palette.canvas }]}>
        <View
          style={[
            styles.header,
            { backgroundColor: palette.surface, borderBottomColor: palette.line },
          ]}
        >
          <View>
            <Text style={[styles.title, { color: palette.ink }]}>
              {isAr ? 'الإشعارات' : 'Notifications'}
            </Text>
            <Text style={[styles.sub, { color: palette.muted }]}>
              {unreadCount > 0
                ? isAr
                  ? `${unreadCount} غير مقروءة`
                  : `${unreadCount} non lue(s)`
                : isAr
                  ? 'كلها مقروءة'
                  : 'Tout est à jour'}
            </Text>
          </View>
          <View style={styles.headerActions}>
            {unreadCount > 0 ? (
              <Pressable
                onPress={onMarkAllRead}
                style={[styles.markAllBtn, { borderColor: palette.primary }]}
              >
                <Text style={[styles.markAllText, { color: palette.primary }]}>
                  {isAr ? 'قراءة الكل' : 'Tout lire'}
                </Text>
              </Pressable>
            ) : null}
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={palette.ink} />
            </Pressable>
          </View>
        </View>

        <FlatList
          data={notifications}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons
                name="notifications-off-outline"
                size={38}
                color={palette.muted}
              />
              <Text style={[styles.emptyText, { color: palette.muted }]}>
                {isAr ? 'لا توجد إشعارات حالياً.' : 'Aucune notification reçue.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const color = severityColor(item.severity);
            const unread = !item.readAt;
            return (
              <Pressable
                onPress={() => onPressNotification(item)}
                style={[
                  styles.itemCard,
                  {
                    backgroundColor: palette.surface,
                    borderColor: unread ? color : palette.line,
                    borderLeftWidth: 4,
                    borderLeftColor: color,
                  },
                ]}
              >
                <View style={styles.itemHead}>
                  <Text style={[styles.itemTitle, { color: palette.ink }]}>
                    {item.title}
                  </Text>
                  {unread ? (
                    <View style={[styles.dot, { backgroundColor: color }]} />
                  ) : null}
                </View>
                <Text style={[styles.itemBody, { color: palette.muted }]}>
                  {item.body}
                </Text>
                <Text style={[styles.itemDate, { color: palette.muted }]}>
                  {new Date(item.createdAt).toLocaleString(
                    isAr ? 'ar-DZ' : 'fr-FR'
                  )}
                </Text>
              </Pressable>
            );
          }}
        />
        <View
          style={[
            styles.footer,
            { backgroundColor: palette.surface, borderTopColor: palette.line },
          ]}
        >
          <Pressable
            onPress={onClose}
            style={[styles.closeFooterBtn, { backgroundColor: palette.canvasSoft }]}
          >
            <Text style={[styles.closeFooterText, { color: palette.ink }]}>
              {t('close')}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  title: { fontSize: 18, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  markAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  markAllText: { fontSize: 12, fontWeight: '700' },
  closeBtn: { padding: 4 },
  listContent: { padding: 14, gap: 10 },
  emptyBox: { alignItems: 'center', paddingTop: 60, gap: 10 },
  emptyText: { fontSize: 14, fontWeight: '600' },
  itemCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
    gap: 5,
  },
  itemHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  itemTitle: { flex: 1, fontSize: 14, fontWeight: '800' },
  dot: { width: 9, height: 9, borderRadius: 99 },
  itemBody: { fontSize: 13, lineHeight: 18 },
  itemDate: { fontSize: 11, marginTop: 2 },
  footer: { padding: 12, borderTopWidth: 1 },
  closeFooterBtn: {
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeFooterText: { fontSize: 14, fontWeight: '800' },
});
