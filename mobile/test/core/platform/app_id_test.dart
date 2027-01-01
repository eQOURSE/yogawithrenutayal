import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('FR-001 approved app identifiers are consistent across platforms', () {
    final gradle = File('android/app/build.gradle.kts').readAsStringSync();
    final activity = File(
      'android/app/src/main/kotlin/com/yogawithrenutayal/app/MainActivity.kt',
    ).readAsStringSync();
    final xcode = File('ios/Runner.xcodeproj/project.pbxproj')
        .readAsStringSync();

    expect(gradle, contains('namespace = "com.yogawithrenutayal.app"'));
    expect(gradle, contains('applicationId = "com.yogawithrenutayal.app"'));
    expect(activity, contains('package com.yogawithrenutayal.app'));
    expect(xcode, contains('com.yogawithrenutayal.app.dev'));
    expect(xcode, contains('com.yogawithrenutayal.app.staging'));
    expect(xcode, contains('com.yogawithrenutayal.app'));
  });
}
