import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/clock/app_clock.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';
import 'package:yoga_with_renu_tayal/features/profile/data/account_repository.dart';
import 'package:yoga_with_renu_tayal/features/profile/domain/account_repository.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/account_actions.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';

final _editorData = FutureProvider.autoDispose((ref) async {
  final repository = ref.watch(accountRepositoryProvider);
  final profile = await repository.profile();
  return (profile: profile, requirements: await repository.requirements());
}, retry: (_, _) => null);

class EditAccountScreen extends ConsumerWidget {
  const EditAccountScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: AppBar(title: const Text(AppStrings.accountEditProfile)),
    body: ref
        .watch(_editorData)
        .when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (error, _) => Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(accountErrorMessage(error)),
                TextButton(
                  onPressed: () => ref.invalidate(_editorData),
                  child: const Text(AppStrings.retry),
                ),
              ],
            ),
          ),
          data: (data) => _ProfileForm(data.profile, data.requirements),
        ),
  );
}

class _ProfileForm extends ConsumerStatefulWidget {
  const _ProfileForm(this.profile, this.requirements);

  final StudentProfile profile;
  final RegistrationRequirements requirements;

  @override
  ConsumerState<_ProfileForm> createState() => _ProfileFormState();
}

class _ProfileFormState extends ConsumerState<_ProfileForm> {
  late final _name = TextEditingController(text: widget.profile.fullName);
  late final _email = TextEditingController(text: widget.profile.email);
  late var _dob = widget.profile.dateOfBirth;
  late var _gender = widget.profile.gender;
  bool _consent = false;
  bool _busy = false;
  Object? _error;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    super.dispose();
  }

  ProfileEdit get _edit => ProfileEdit.fromProfile(
    widget.profile,
    fullName: _name.text,
    email: _email.text,
    dateOfBirth: _dob,
    gender: _gender,
  );

  Future<void> _pickDate(DateTime today) async {
    final last = DateTime(today.year, today.month, today.day);
    final first = DateTime(1900);
    final current = DateTime.tryParse(_dob);
    final date = await showDatePicker(
      context: context,
      currentDate: last,
      firstDate: first,
      lastDate: last,
      initialDate:
          current != null && !current.isBefore(first) && !current.isAfter(last)
          ? current
          : last,
    );
    if (!mounted || date == null) return;
    setState(() {
      _dob = date.toIso8601String().split('T').first;
      _consent = false;
      _error = null;
    });
  }

  Future<void> _save(bool needsConsent) async {
    final edit = ProfileEdit(
      _edit.fields,
      consentVersion: needsConsent
          ? widget.requirements.parentalConsent.version
          : null,
    );
    final repository = ref.read(accountRepositoryProvider);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final profile = await repository.updateProfile(edit);
      if (!mounted) return;
      ref.read(authControllerProvider.notifier).updateAccountProfile(profile);
      Navigator.of(context).pop();
    } catch (error) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = error;
        });
      }
    }
  }

  String? _fieldError(ProfileField field) {
    final error = _error;
    return error is AccountFailure && error.fields.contains(field)
        ? AppStrings.accountInvalidField
        : null;
  }

  @override
  Widget build(BuildContext context) {
    final today = ref.watch(appClockProvider).istNow();
    final edit = _edit;
    final needsConsent = edit.needsConsent(
      today,
      widget.requirements.minimumAgeWithoutConsent,
    );
    return SingleChildScrollView(
      child: ResponsiveBody(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: _name,
              enabled: !_busy,
              onChanged: (_) => setState(() => _error = null),
              decoration: InputDecoration(
                labelText: AppStrings.fullNameLabel,
                errorText: _fieldError(ProfileField.fullName),
              ),
            ),
            TextField(
              controller: _email,
              enabled: !_busy,
              keyboardType: TextInputType.emailAddress,
              onChanged: (_) => setState(() => _error = null),
              decoration: InputDecoration(
                labelText: AppStrings.emailLabel,
                errorText: _fieldError(ProfileField.email),
              ),
            ),
            InputDecorator(
              decoration: InputDecoration(
                labelText: AppStrings.dobLabel,
                errorText: _fieldError(ProfileField.dateOfBirth),
              ),
              child: TextButton(
                onPressed: _busy ? null : () => _pickDate(today),
                child: Text(_dob),
              ),
            ),
            DropdownButtonFormField<String>(
              initialValue: _gender,
              items: [
                for (final gender in widget.requirements.genders)
                  DropdownMenuItem(value: gender, child: Text(gender)),
              ],
              onChanged: _busy
                  ? null
                  : (value) => setState(() {
                      if (value != null) _gender = value;
                      _error = null;
                    }),
              decoration: InputDecoration(
                labelText: AppStrings.genderLabel,
                errorText: _fieldError(ProfileField.gender),
              ),
            ),
            if (needsConsent)
              CheckboxListTile(
                value: _consent,
                title: Text(widget.requirements.parentalConsent.title),
                subtitle: _fieldError(ProfileField.parentalConsent) == null
                    ? null
                    : const Text(AppStrings.accountInvalidField),
                onChanged: _busy
                    ? null
                    : (value) => setState(() => _consent = value ?? false),
              ),
            if (_busy) const LinearProgressIndicator(),
            if (_error case final error?)
              if (error is! AccountFailure || error.fields.isEmpty)
                Text(accountErrorMessage(error)),
            FilledButton(
              onPressed:
                  _busy || edit.fields.isEmpty || (needsConsent && !_consent)
                  ? null
                  : () => _save(needsConsent),
              child: const Text(AppStrings.accountSaveProfile),
            ),
          ],
        ),
      ),
    );
  }
}

class AccountOtpScreen extends ConsumerStatefulWidget {
  const AccountOtpScreen({super.key, required this.deletion});

  final bool deletion;

  @override
  ConsumerState<AccountOtpScreen> createState() => _AccountOtpScreenState();
}

class _AccountOtpScreenState extends ConsumerState<AccountOtpScreen> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  final _confirmation = TextEditingController();
  String? _challenge;
  String? _verifiedPhone;
  String? _newPhone;
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    _confirmation.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() operation) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await operation();
    } catch (error) {
      if (mounted) setState(() => _error = accountErrorMessage(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _send() => _run(() async {
    final auth = ref.read(authControllerProvider);
    final controller = ref.read(authControllerProvider.notifier);
    final newPhone = controller.normalizePhone(_phone.text);
    final phone = widget.deletion ? auth.phoneNumber : newPhone;
    if (phone == null || phone.isEmpty) {
      setState(() => _error = AppStrings.invalidMobileError);
      return;
    }
    if (!widget.deletion && newPhone == auth.phoneNumber) {
      setState(() => _error = AppStrings.accountPhoneUnchanged);
      return;
    }
    final challenge = await ref.read(accountActionsProvider).sendCode(phone);
    if (!mounted) return;
    setState(() {
      _challenge = challenge;
      _newPhone = newPhone;
      _code.clear();
    });
  });

  Future<void> _submit() => _run(() async {
    final actions = ref.read(accountActionsProvider);
    final auth = ref.read(authControllerProvider.notifier);
    if (widget.deletion) {
      final purgeAfter = await actions.delete(
        _challenge!,
        _code.text,
        _confirmation.text,
      );
      await auth.finishAccountDeletion(purgeAfter);
      return;
    }
    if (_verifiedPhone == null) {
      await actions.verifyNewPhone(_challenge!, _code.text);
      if (!mounted) return;
      setState(() => _verifiedPhone = _newPhone);
    }
    final profile = await actions.syncPhone(_verifiedPhone!);
    auth.updateAccountProfile(profile);
    if (mounted) Navigator.of(context).pop();
  });

  @override
  Widget build(BuildContext context) {
    final canVerify =
        RegExp(r'^\d{6}$').hasMatch(_code.text) &&
        (!widget.deletion || _confirmation.text == deletionConfirmation);
    return PopScope(
      canPop: !_busy,
      child: Scaffold(
        appBar: AppBar(
          title: Text(
            widget.deletion
                ? AppStrings.deleteAccountAction
                : AppStrings.accountChangePhone,
          ),
        ),
        body: SingleChildScrollView(
          child: ResponsiveBody(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (widget.deletion)
                  const Text(AppStrings.accountDeletionWindow),
                if (!widget.deletion)
                  TextField(
                    controller: _phone,
                    enabled: !_busy && _challenge == null,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(
                      labelText: AppStrings.accountNewPhone,
                      prefixText: '+91 ',
                    ),
                  ),
                if (_challenge == null)
                  FilledButton(
                    onPressed: _busy ? null : _send,
                    child: const Text(AppStrings.accountSendCode),
                  ),
                if (_challenge != null && _verifiedPhone == null) ...[
                  TextField(
                    controller: _code,
                    enabled: !_busy,
                    keyboardType: TextInputType.number,
                    autofillHints: const [AutofillHints.oneTimeCode],
                    maxLength: 6,
                    decoration: const InputDecoration(
                      labelText: AppStrings.otpLabel,
                    ),
                    onChanged: (_) => setState(() {}),
                  ),
                  if (widget.deletion)
                    TextField(
                      controller: _confirmation,
                      enabled: !_busy,
                      decoration: const InputDecoration(
                        labelText: AppStrings.accountDeletionInput,
                      ),
                      onChanged: (_) => setState(() {}),
                    ),
                  FilledButton(
                    onPressed: _busy || !canVerify ? null : _submit,
                    child: Text(
                      widget.deletion
                          ? AppStrings.deleteAccountAction
                          : AppStrings.accountVerifyPhone,
                    ),
                  ),
                ],
                if (_verifiedPhone != null) ...[
                  const Text(AppStrings.accountPhoneSync),
                  FilledButton(
                    onPressed: _busy ? null : _submit,
                    child: const Text(AppStrings.retry),
                  ),
                ],
                if (_busy) const LinearProgressIndicator(),
                if (_error case final error?) Text(error),
                TextButton(
                  onPressed: _busy ? null : () => Navigator.of(context).pop(),
                  child: const Text(AppStrings.accountCancel),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
