import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('FR-001 mobile CI has timeouts, Java 17, and pinned actions', () {
    final workflow = File('../.github/workflows/mobile.yml').readAsStringSync();
    expect(workflow, contains('timeout-minutes:'));
    expect(workflow, contains('actions/setup-java@'));
    expect(workflow, contains('java-version: \'17\''));
    expect(workflow, contains('flutter-version: \'3.50.1\''));
    expect(workflow, contains('subosito/flutter-action@'));
    expect(workflow, contains('dart run tool/check_manifests.dart'));
  });
}
