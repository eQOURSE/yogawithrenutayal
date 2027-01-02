import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:webview_flutter_platform_interface/webview_flutter_platform_interface.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/free_video_playback.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';

void main() {
  const playerAsset = 'packages/youtube_player_iframe/assets/player.html';
  late _WebViewPlatform platform;
  late List<MethodCall> systemCalls;

  setUp(() {
    final previous = WebViewPlatform.instance;
    platform = _WebViewPlatform();
    WebViewPlatform.instance = platform;
    systemCalls = [];
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    const codec = StringCodec();
    messenger.setMockMessageHandler('flutter/assets', (message) async {
      if (codec.decodeMessage(message) == playerAsset) {
        return codec.encodeMessage('<div id="<<playerId>>"></div>');
      }
      return null;
    });
    messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      systemCalls.add(call);
      return null;
    });
    addTearDown(() {
      if (previous != null) WebViewPlatform.instance = previous;
      messenger.setMockMethodCallHandler(SystemChannels.platform, null);
      messenger.setMockMessageHandler('flutter/assets', null);
      rootBundle.evict(playerAsset);
    });
  });

  Widget playback() => ProviderScope(
    child: MaterialApp(
      home: Scaffold(
        body: Consumer(
          builder: (context, ref, _) =>
              ref.watch(freeVideoPlayerBuilderProvider)('sampleVid01', 0),
        ),
      ),
    ),
  );

  testWidgets(
    'FR-030 FR-031 FR-032 FR-107 native player cues at zero with YouTube controls on every opening',
    (tester) async {
      for (var opening = 0; opening < 2; opening++) {
        await tester.pumpWidget(playback());
        await tester.pumpAndSettle();
        final player = tester.widget<YoutubePlayer>(find.byType(YoutubePlayer));
        expect(player.controller.params.showControls, isTrue);
        expect(player.controller.params.showFullscreenButton, isTrue);
        expect(player.controller.params.privacyEnhancedMode, isTrue);
        final view = platform.views[opening];
        expect(view.scripts, [
          'player.cueVideoById({"videoId":"sampleVid01","startSeconds":0.0,"endSeconds":null});',
        ]);

        view.send('FullscreenButtonPressed');
        await tester.pumpAndSettle();
        view.send('FullscreenButtonPressed');
        await tester.pumpAndSettle();
        expect(
          systemCalls
              .where(
                (call) =>
                    call.method == 'SystemChrome.setPreferredOrientations',
              )
              .map((call) => call.arguments),
          [
            [
              'DeviceOrientation.landscapeLeft',
              'DeviceOrientation.landscapeRight',
            ],
            <String>[],
          ],
        );
        systemCalls.clear();
        await tester.pumpWidget(const SizedBox());
        await tester.pumpAndSettle();
        expect(view.channelRemoved, isTrue);
        expect(view.scripts.last, 'player.stopVideo();');
      }
    },
  );

  testWidgets('FR-030 a failed player cue is retryable', (tester) async {
    platform.rejectCue = true;
    await tester.pumpWidget(playback());
    await tester.pumpAndSettle();
    expect(find.text(AppStrings.freeVideoPlaybackError), findsOneWidget);

    platform.rejectCue = false;
    await tester.tap(find.text(AppStrings.retry));
    await tester.pumpAndSettle();
    expect(find.byType(YoutubePlayer), findsOneWidget);
    expect(platform.views.last.scripts.single, contains('"startSeconds":0.0'));
    await tester.pumpWidget(const SizedBox());
    await tester.pumpAndSettle();
  });
}

class _WebViewPlatform extends WebViewPlatform {
  final views = <_WebViewController>[];
  bool rejectCue = false;

  @override
  PlatformWebViewController createPlatformWebViewController(
    PlatformWebViewControllerCreationParams params,
  ) {
    final controller = _WebViewController(params, rejectCue: rejectCue);
    views.add(controller);
    return controller;
  }

  @override
  PlatformNavigationDelegate createPlatformNavigationDelegate(
    PlatformNavigationDelegateCreationParams params,
  ) => _NavigationDelegate(params);

  @override
  PlatformWebViewWidget createPlatformWebViewWidget(
    PlatformWebViewWidgetCreationParams params,
  ) => _WebViewWidget(params);
}

class _WebViewController extends PlatformWebViewController {
  _WebViewController(
    PlatformWebViewControllerCreationParams params, {
    required this.rejectCue,
  }) : super.implementation(params);

  final bool rejectCue;
  final scripts = <String>[];
  late JavaScriptChannelParams channel;
  bool channelRemoved = false;

  void send(String event) => channel.onMessageReceived(
    JavaScriptMessage(
      message: jsonEncode({'playerId': channel.name, event: ''}),
    ),
  );

  @override
  Future<void> addJavaScriptChannel(JavaScriptChannelParams params) async {
    channel = params;
  }

  @override
  Future<void> loadHtmlString(String html, {String? baseUrl}) async {
    send('Ready');
  }

  @override
  Future<void> runJavaScript(String javaScript) async {
    if (rejectCue && javaScript.startsWith('player.cueVideoById')) {
      throw PlatformException(code: 'TEST_WEBVIEW_UNAVAILABLE');
    }
    scripts.add(javaScript);
  }

  @override
  Future<void> removeJavaScriptChannel(String javaScriptChannelName) async {
    channelRemoved = true;
  }

  @override
  Future<void> enableZoom(bool enabled) async {}

  @override
  Future<void> setJavaScriptMode(JavaScriptMode javaScriptMode) async {}

  @override
  Future<void> setUserAgent(String? userAgent) async {}

  @override
  Future<void> setBackgroundColor(Color color) async {}

  @override
  Future<void> setPlatformNavigationDelegate(
    PlatformNavigationDelegate handler,
  ) async {}
}

class _NavigationDelegate extends PlatformNavigationDelegate {
  _NavigationDelegate(PlatformNavigationDelegateCreationParams params)
    : super.implementation(params);

  @override
  Future<void> setOnNavigationRequest(
    NavigationRequestCallback onNavigationRequest,
  ) async {}

  @override
  Future<void> setOnWebResourceError(
    WebResourceErrorCallback onWebResourceError,
  ) async {}
}

class _WebViewWidget extends PlatformWebViewWidget {
  _WebViewWidget(PlatformWebViewWidgetCreationParams params)
    : super.implementation(params);

  @override
  Widget build(BuildContext context) => const SizedBox.expand();
}
