import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';

/// Labelled input field following `design.md` §6.3 (persistent label above input).
class AppTextField extends StatelessWidget {
  const AppTextField({
    super.key,
    required this.label,
    this.controller,
    this.fieldKey,
    this.hintText,
    this.errorText,
    this.keyboardType,
    this.onChanged,
    this.onSubmitted,
    this.prefix,
    this.textInputAction,
    this.autofillHints,
    this.inputFormatters,
    this.maxLength,
    this.readOnly = false,
    this.onTap,
  });

  final String label;
  final TextEditingController? controller;
  final Key? fieldKey;
  final String? hintText;
  final String? errorText;
  final TextInputType? keyboardType;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final Widget? prefix;
  final TextInputAction? textInputAction;
  final Iterable<String>? autofillHints;
  final List<TextInputFormatter>? inputFormatters;
  final int? maxLength;
  final bool readOnly;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ExcludeSemantics(child: Text(label, style: AppTypography.labelMd)),
        const SizedBox(height: AppSpacing.sm),
        Semantics(
          label: label,
          child: TextField(
            key: fieldKey,
            controller: controller,
            keyboardType: keyboardType,
            onChanged: onChanged,
            onSubmitted: onSubmitted,
            textInputAction: textInputAction,
            autofillHints: autofillHints,
            inputFormatters: inputFormatters,
            maxLength: maxLength,
            readOnly: readOnly,
            onTap: onTap,
            style: AppTypography.bodyLg,
            decoration: InputDecoration(
              hintText: hintText,
              hintStyle: AppTypography.bodyLg.copyWith(
                color: AppColors.textMuted,
              ),
              errorText: errorText,
              errorMaxLines: 3,
              errorStyle: AppTypography.bodySm.copyWith(color: AppColors.error),
              prefixIcon: prefix,
              counterText: '',
            ),
          ),
        ),
      ],
    );
  }
}
