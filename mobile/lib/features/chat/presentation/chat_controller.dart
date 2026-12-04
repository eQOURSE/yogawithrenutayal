import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/clock/app_clock.dart';
import 'package:yoga_with_renu_tayal/features/chat/domain/chat_models.dart';

/// Controller for Instructor Chat and Support Chat (`FR-071`–`FR-084`).
class ChatController extends Notifier<ChatState> {
  @override
  ChatState build() {
    final nowUtc = ref.read(appClockProvider).now();
    return ChatState(
      activeChannel: ChatChannel.instructor,
      messages: [
        ChatMessage(
          id: 'inst-1',
          channel: ChatChannel.instructor,
          senderLabel: 'Renu Tayal (Instructor)',
          isFromStudent: false,
          body: 'Please keep a yoga strap or towel nearby for shoulder stretches today.',
          sentAtUtc: nowUtc.subtract(const Duration(hours: 1)),
          timeLabel: '6:45 AM',
        ),
        ChatMessage(
          id: 'sup-1',
          channel: ChatChannel.support,
          senderLabel: 'Support Team',
          isFromStudent: false,
          body:
              'Ask us here for billing, store invoices, or account questions.',
          sentAtUtc: nowUtc.subtract(const Duration(hours: 2)),
          timeLabel: 'Yesterday',
        ),
      ],
    );
  }

  void selectChannel(ChatChannel channel) {
    state = state.copyWith(activeChannel: channel);
  }

  void sendMessage(String text) {
    final trimmed = text.trim();
    if (trimmed.isEmpty) return;

    final clock = ref.read(appClockProvider);
    final ist = clock.istNow();
    final hour12 = ist.hour == 0
        ? 12
        : (ist.hour > 12 ? ist.hour - 12 : ist.hour);
    final period = ist.hour >= 12 ? 'PM' : 'AM';
    final timeLabel =
        '$hour12:${ist.minute.toString().padLeft(2, '0')} $period';

    final msg = ChatMessage(
      id: 'msg-${state.messages.length + 1}',
      channel: state.activeChannel,
      senderLabel: 'You',
      isFromStudent: true,
      body: trimmed,
      sentAtUtc: clock.now(),
      timeLabel: timeLabel,
    );

    state = state.copyWith(messages: [...state.messages, msg]);
  }

  void deleteMessage(String messageId) {
    final nowUtc = ref.read(appClockProvider).now();
    state = state.copyWith(
      messages: state.messages.map((msg) {
        if (msg.id == messageId && msg.canModifyAt(nowUtc)) {
          return msg.copyWith(isDeleted: true);
        }
        return msg;
      }).toList(),
    );
  }
}

final chatControllerProvider = NotifierProvider<ChatController, ChatState>(
  ChatController.new,
);
