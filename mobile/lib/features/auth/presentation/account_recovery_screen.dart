import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/clock/app_clock.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';
import 'package:yoga_with_renu_tayal/features/profile/domain/account_repository.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/account_actions.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';

/// Pending-deletion recovery after a fresh phone sign-in (FR-008–FR-011).
class AccountRecoveryScreen extends ConsumerStatefulWidget {
  const AccountRecoveryScreen({super.key});

  @override
  ConsumerState<AccountRecoveryScreen> createState() =>
      _AccountRecoveryScreenState();
}

class _AccountRecoveryScreenState extends ConsumerState<AccountRecoveryScreen> {
  bool _confirmed = false;
  bool _busy = false;
  String? _error;

  Future<void> _restore() async {
    final actions = ref.read(accountActionsProvider);
    final auth = ref.read(authControllerProvider.notifier);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final session = await actions.restore();
      await auth.acceptRecoveredSession(session);
    } on AccountFailure catch (error) {
      if (error.kind == AccountFailureKind.windowClosed) {
        await auth.leaveRecovery(message: AppStrings.accountWindowEnded);
      } else if (mounted) {
        setState(() => _error = accountErrorMessage(error));
      }
    } catch (error) {
      if (mounted) setState(() => _error = accountErrorMessage(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(authControllerProvider);
    final clock = ref.watch(appClockProvider);
    final date = DateTime.tryParse(state.purgeAfter ?? '');
    final label = date == null ? null : accountIstDate(date, clock);
    return Scaffold(
      backgroundColor: AppColors.surfaceAlt,
      body: SafeArea(
        child: SingleChildScrollView(
          child: ResponsiveBody(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  AppStrings.accountRecoveryTitle,
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
                if (label != null)
                  Text(
                    state.deletionRequested
                        ? AppStrings.accountDeletionRequested(label)
                        : AppStrings.accountRecoverUntil(label),
                  ),
                if (!state.recoveryNeedsSignIn) ...[
                  CheckboxListTile(
                    value: _confirmed,
                    title: const Text(AppStrings.accountRestoreCheck),
                    onChanged: _busy
                        ? null
                        : (value) =>
                              setState(() => _confirmed = value ?? false),
                  ),
                  FilledButton(
                    onPressed: _busy || !_confirmed ? null : _restore,
                    child: const Text(AppStrings.accountRestore),
                  ),
                ],
                if (_busy) const LinearProgressIndicator(),
                if (_error case final error?) Text(error),
                TextButton(
                  onPressed: _busy
                      ? null
                      : () => ref
                            .read(authControllerProvider.notifier)
                            .leaveRecovery(),
                  child: const Text(AppStrings.accountSignIn),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
