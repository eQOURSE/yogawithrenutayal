/// Categories of student notifications (`FR-085`–`FR-092`).
enum NotificationKind {
  premiereReminder,
  expiryReminder,
  announcement,
  extension,
}

/// Pure-Dart notification entry.
class AppNotification {
  const AppNotification({
    required this.id,
    required this.kind,
    required this.title,
    required this.body,
    required this.timeLabel,
    required this.isRead,
  });

  final String id;
  final NotificationKind kind;
  final String title;
  final String body;
  final String timeLabel;
  final bool isRead;

  AppNotification copyWith({bool? isRead}) {
    return AppNotification(
      id: id,
      kind: kind,
      title: title,
      body: body,
      timeLabel: timeLabel,
      isRead: isRead ?? this.isRead,
    );
  }
}
