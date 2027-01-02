import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/services.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/error_state.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';

typedef FreeVideoPlayerBuilder = Widget Function(
  String youtubeVideoId,
  double startSeconds,
);

final freeVideoPlayerBuilderProvider = Provider<FreeVideoPlayerBuilder>(
  (_) =>
      (youtubeVideoId, startSeconds) => _FreeVideoPlayback(
        key: ValueKey(youtubeVideoId),
        youtubeVideoId: youtubeVideoId,
        startSeconds: startSeconds,
      ),
);

class _FreeVideoPlayback extends StatefulWidget {
  const _FreeVideoPlayback({
    super.key,
    required this.youtubeVideoId,
    required this.startSeconds,
  });

  final String youtubeVideoId;
  final double startSeconds;

  @override
  State<_FreeVideoPlayback> createState() => _FreeVideoPlaybackState();
}

class _FreeVideoPlaybackState extends State<_FreeVideoPlayback> {
  static const _minimumIframeHeight = 200.0;
  static const _videoAspectRatio = 16 / 9;

  late YoutubePlayerController _controller;
  late Future<void> _cue;
  bool _fullscreen = false;

  @override
  void initState() {
    super.initState();
    _openPlayer();
  }

  void _openPlayer() {
    _controller = YoutubePlayerController(
      key: widget.youtubeVideoId,
      params: const YoutubePlayerParams(
        showControls: true,
        showFullscreenButton: true,
      ),
    )..setFullScreenListener(_onFullscreenChanged);
    _cue = _controller.cueVideoById(
      videoId: widget.youtubeVideoId,
      startSeconds: widget.startSeconds,
    );
  }

  void _retryPlayback() {
    _onFullscreenChanged(false);
    unawaited(_controller.close());
    setState(_openPlayer);
  }

  void _onFullscreenChanged(bool fullscreen) {
    if (!mounted || fullscreen == _fullscreen) return;
    _fullscreen = fullscreen;
    unawaited(
      SystemChrome.setPreferredOrientations(
        fullscreen
            ? [
                DeviceOrientation.landscapeLeft,
                DeviceOrientation.landscapeRight,
              ]
            : [],
      ),
    );
  }

  @override
  void dispose() {
    _onFullscreenChanged(false);
    unawaited(_controller.close());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<void>(
    future: _cue,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.done &&
          snapshot.hasError) {
        return ErrorState(
          message: AppStrings.freeVideoPlaybackError,
          onRetry: _retryPlayback,
        );
      }
      return LayoutBuilder(
        builder: (context, constraints) => YoutubePlayer(
          key: ObjectKey(_controller),
          controller: _controller,
          aspectRatio: math.min(
            _videoAspectRatio,
            constraints.maxWidth / _minimumIframeHeight,
          ),
          autoFullScreen: false,
          enableFullScreenOnVerticalDrag: false,
        ),
      );
    },
  );
}
