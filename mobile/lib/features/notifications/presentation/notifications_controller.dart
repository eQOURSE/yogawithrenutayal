import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/features/notifications/domain/notification_models.dart';

/// Manages notification history and read/unread state (`FR-085`–`FR-092`).
class NotificationsController extends Notifier<List<AppNotification>> {
  @override
  List<AppNotification> build() => const [
    AppNotification(
      id: 'notif-1',
      kind: NotificationKind.premiereReminder,
      title: 'Today\'s premiere is ready',
      body: 'Morning Vinyasa Flow is looping today until 12:00 AM IST.',
      timeLabel: '6:00 AM IST',
      isRead: false,
    ),
    AppNotification(
      id: 'notif-2',
      kind: NotificationKind.expiryReminder,
      title: 'Subscription renewal reminder',
      body: 'Your monthly plan expires in 7 days. Renew manually anytime.',
      timeLabel: 'Yesterday',
      isRead: false,
    ),
    AppNotification(
      id: 'notif-3',
      kind: NotificationKind.announcement,
      title: 'Restorative practice update',
      body: 'New shoulder mobility session added to the free library.',
      timeLabel: '2 days ago',
      isRead: true,
    ),
  ];

  void markAllRead() {
    state = state.map((n) => n.copyWith(isRead: true)).toList();
  }

  void markRead(String id) {
    state = state
        .map((n) => n.id == id ? n.copyWith(isRead: true) : n)
        .toList();
  }
}

final notificationsControllerProvider =
    NotifierProvider<NotificationsController, List<AppNotification>>(
      NotificationsController.new,
    );

final unreadNotificationsCountProvider = Provider<int>(
  (ref) =>
      ref.watch(notificationsControllerProvider).where((n) => !n.isRead).length,
);
