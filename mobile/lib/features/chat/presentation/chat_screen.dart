import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/clock/app_clock.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/chat/domain/chat_models.dart';
import 'package:yoga_with_renu_tayal/features/chat/presentation/chat_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_header.dart';

/// Separate Instructor Chat and Support Chat (`FR-071`–`FR-084`).
class ChatScreen extends ConsumerStatefulWidget {
  const ChatScreen({super.key});

  @override
  ConsumerState<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends ConsumerState<ChatScreen> {
  final _composerController = TextEditingController();

  @override
  void dispose() {
    _composerController.dispose();
    super.dispose();
  }

  void _handleSend() {
    final text = _composerController.text;
    if (text.trim().isEmpty) return;
    ref.read(chatControllerProvider.notifier).sendMessage(text);
    _composerController.clear();
  }

  @override
  Widget build(BuildContext context) {
    final chatState = ref.watch(chatControllerProvider);
    final controller = ref.read(chatControllerProvider.notifier);
    final nowUtc = ref.read(appClockProvider).now();
    final visible = chatState.visibleMessages;

    String? latestDeletableOwnId;
    for (final msg in visible.reversed) {
      if (msg.canModifyAt(nowUtc)) {
        latestDeletableOwnId = msg.id;
        break;
      }
    }

    return Scaffold(
      backgroundColor: AppColors.surfaceAlt,
      appBar: AppHeader(
        toolbarHeight: AppHeader.heightFor(context),
        title: AppStrings.chatHeaderTitle,
        isBrandHeader: false,
        showBackButton: true,
      ),
      body: Column(
        children: [
          Expanded(
            child: CustomScrollView(
              slivers: [
                SliverToBoxAdapter(
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.xl,
                      vertical: AppSpacing.sm,
                    ),
                    decoration: const BoxDecoration(
                      color: AppColors.surface,
                      border: Border(
                        bottom: BorderSide(color: AppColors.divider),
                      ),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: _ChannelTab(
                            label: AppStrings.instructorChatTab,
                            selected:
                                chatState.activeChannel ==
                                ChatChannel.instructor,
                            onTap: () => controller.selectChannel(
                              ChatChannel.instructor,
                            ),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        Expanded(
                          child: _ChannelTab(
                            label: AppStrings.supportChatTab,
                            selected:
                                chatState.activeChannel == ChatChannel.support,
                            onTap: () =>
                                controller.selectChannel(ChatChannel.support),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                SliverPadding(
                  padding: const EdgeInsets.all(AppSpacing.xl),
                  sliver: SliverList.builder(
                    itemCount: visible.length + 1,
                    itemBuilder: (context, index) {
                      if (index == 0) {
                        return const Padding(
                          padding: EdgeInsets.only(bottom: AppSpacing.md),
                          child: Text(
                            AppStrings.chatAttachmentsNote,
                            style: AppTypography.bodySm,
                          ),
                        );
                      }
                      final msg = visible[index - 1];
                      final isLatestDeletable = msg.id == latestDeletableOwnId;
                      return Padding(
                        padding: const EdgeInsets.only(bottom: AppSpacing.md),
                        child: _MessageBubble(
                          message: msg,
                          showDeleteButton: msg.canModifyAt(nowUtc),
                          deleteKey: isLatestDeletable
                              ? const Key('delete_latest_own_message')
                              : null,
                          onDelete: () => controller.deleteMessage(msg.id),
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
          Container(
            decoration: const BoxDecoration(
              color: AppColors.surface,
              border: Border(top: BorderSide(color: AppColors.divider)),
            ),
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.lg,
              vertical: AppSpacing.sm,
            ),
            child: SafeArea(
              top: false,
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      key: const Key('chat_composer_input'),
                      controller: _composerController,
                      style: AppTypography.bodyMd.copyWith(
                        color: AppColors.textPrimary,
                      ),
                      decoration: InputDecoration(
                        hintText: AppStrings.chatComposerHint,
                        hintStyle: AppTypography.bodyMd.copyWith(
                          color: AppColors.textMuted,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(AppRadius.pill),
                          borderSide: const BorderSide(
                            color: AppColors.controlBorder,
                          ),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(AppRadius.pill),
                          borderSide: const BorderSide(
                            color: AppColors.controlBorder,
                          ),
                        ),
                      ),
                      onSubmitted: (_) => _handleSend(),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  Container(
                    width: AppSizes.touchMin,
                    height: AppSizes.touchMin,
                    decoration: const BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: AppColors.primaryButtonGradient,
                    ),
                    child: IconButton(
                      key: const Key('chat_send_button'),
                      icon: const Icon(
                        Icons.send_outlined,
                        color: AppColors.textPrimary,
                      ),
                      tooltip: 'Send message',
                      onPressed: _handleSend,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ChannelTab extends StatelessWidget {
  const _ChannelTab({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      selected: selected,
      child: TextButton(
        onPressed: onTap,
        style: TextButton.styleFrom(
          minimumSize: const Size(0, AppSizes.touchMin),
          padding: const EdgeInsets.all(AppSpacing.sm),
          backgroundColor: selected ? AppColors.primary : AppColors.surfaceAlt,
          foregroundColor: selected
              ? AppColors.textInverse
              : AppColors.textSecondary,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppRadius.pill),
          ),
        ),
        child: Text(
          label,
          textAlign: TextAlign.center,
          style: AppTypography.labelMd.copyWith(
            color: selected ? AppColors.textInverse : AppColors.textSecondary,
          ),
        ),
      ),
    );
  }
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({
    required this.message,
    required this.showDeleteButton,
    required this.onDelete,
    this.deleteKey,
  });

  final ChatMessage message;
  final bool showDeleteButton;
  final VoidCallback onDelete;
  final Key? deleteKey;

  @override
  Widget build(BuildContext context) {
    final alignment = message.isFromStudent
        ? CrossAxisAlignment.end
        : CrossAxisAlignment.start;
    final bgColor = message.isFromStudent
        ? AppColors.surfaceHighlight
        : AppColors.surface;

    return Column(
      crossAxisAlignment: alignment,
      children: [
        if (!message.isFromStudent) ...[
          Text(message.senderLabel, style: AppTypography.labelSm),
          const SizedBox(height: AppSpacing.xs),
        ],
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 320),
          child: Container(
            padding: const EdgeInsets.all(AppSpacing.md),
            decoration: BoxDecoration(
              color: bgColor,
              borderRadius: BorderRadius.circular(AppRadius.card),
              border: message.isFromStudent
                  ? null
                  : Border.all(color: AppColors.divider),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  message.isDeleted
                      ? AppStrings.deletedMessagePlaceholder
                      : message.body,
                  style: AppTypography.bodyMd.copyWith(
                    color: message.isDeleted
                        ? AppColors.textSecondary
                        : AppColors.textPrimary,
                    fontStyle: message.isDeleted
                        ? FontStyle.italic
                        : FontStyle.normal,
                  ),
                ),
                const SizedBox(height: AppSpacing.xs),
                Wrap(
                  spacing: AppSpacing.sm,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      message.timeLabel,
                      style: AppTypography.bodySm.copyWith(
                        color: AppColors.textSecondary,
                      ),
                    ),
                    if (showDeleteButton)
                      TextButton(
                        key: deleteKey,
                        onPressed: onDelete,
                        style: TextButton.styleFrom(
                          minimumSize: const Size(
                            AppSizes.touchMin,
                            AppSizes.touchMin,
                          ),
                          foregroundColor: AppColors.error,
                        ),
                        child: const Text(AppStrings.deleteMessage),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
