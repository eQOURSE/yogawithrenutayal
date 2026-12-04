/// Separate student-initiated chat channels (`FR-071`, `FR-084`).
enum ChatChannel { instructor, support }

/// Pure-Dart chat message model (`FR-074`–`FR-078`).
class ChatMessage {
  const ChatMessage({
    required this.id,
    required this.channel,
    required this.senderLabel,
    required this.isFromStudent,
    required this.body,
    required this.sentAtUtc,
    required this.timeLabel,
    this.isDeleted = false,
  });

  final String id;
  final ChatChannel channel;
  final String senderLabel;
  final bool isFromStudent;
  final String body;
  final DateTime sentAtUtc;
  final String timeLabel;
  final bool isDeleted;

  bool canModifyAt(DateTime currentUtc) {
    if (!isFromStudent || isDeleted) return false;
    return currentUtc.difference(sentAtUtc) <= const Duration(minutes: 15);
  }

  ChatMessage copyWith({String? body, bool? isDeleted}) {
    return ChatMessage(
      id: id,
      channel: channel,
      senderLabel: senderLabel,
      isFromStudent: isFromStudent,
      body: body ?? this.body,
      sentAtUtc: sentAtUtc,
      timeLabel: timeLabel,
      isDeleted: isDeleted ?? this.isDeleted,
    );
  }
}

/// Pure-Dart chat screen state.
class ChatState {
  const ChatState({required this.activeChannel, required this.messages});

  final ChatChannel activeChannel;
  final List<ChatMessage> messages;

  List<ChatMessage> get visibleMessages =>
      messages.where((m) => m.channel == activeChannel).toList();

  ChatState copyWith({
    ChatChannel? activeChannel,
    List<ChatMessage>? messages,
  }) {
    return ChatState(
      activeChannel: activeChannel ?? this.activeChannel,
      messages: messages ?? this.messages,
    );
  }
}
