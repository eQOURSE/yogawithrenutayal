import 'package:yoga_with_renu_tayal/features/videos/domain/free_videos.dart';

const testCategory = FreeVideoCategory(id: 'breath', name: 'Breathwork');
const testVideo = FreeVideo(
  id: 'video-1',
  youtubeVideoId: 'sampleVid01',
  title: 'Morning breathing',
  category: testCategory,
  durationSeconds: 65,
);
const testDescription = 'First line\n<b>Second line</b>';

class FakeFreeVideos implements FreeVideoRepository {
  final requests = <({String? query, String? categoryId, String? cursor})>[];
  final detailRequests = <String>[];
  int categoryRequests = 0;
  FreeVideoFailure? listFailure;
  FreeVideoFailure? detailFailure;
  FreeVideoFailure? categoryFailure;
  FreeVideoFailure? pagingFailure;
  Future<FreeVideoPage>? pendingPage;

  @override
  Future<List<FreeVideoCategory>> categories() async {
    categoryRequests++;
    if (categoryFailure case final failure?) throw failure;
    return [testCategory];
  }

  @override
  Future<FreeVideoDetail> detail(String id) async {
    detailRequests.add(id);
    if (detailFailure case final failure?) throw failure;
    if (id != testVideo.id) throw FreeVideoFailure.unavailable;
    return const FreeVideoDetail(
      video: testVideo,
      description: testDescription,
    );
  }

  @override
  Future<FreeVideoPage> list({
    String? query,
    String? categoryId,
    String? cursor,
  }) async {
    requests.add((query: query, categoryId: categoryId, cursor: cursor));
    if (listFailure case final failure?) throw failure;
    if (query == 'missing') return const FreeVideoPage(items: []);
    if (cursor == 'next') {
      if (pendingPage case final page?) return page;
      if (pagingFailure case final failure?) throw failure;
      return const FreeVideoPage(
        items: [
          testVideo,
          FreeVideo(
            id: 'video-3',
            youtubeVideoId: 'sampleVid03',
            title: 'Older session',
            category: testCategory,
          ),
        ],
      );
    }
    return const FreeVideoPage(
      items: [
        testVideo,
        FreeVideo(
          id: 'video-2',
          youtubeVideoId: 'sampleVid02',
          title: 'Next newest',
          category: testCategory,
          durationSeconds: 3661,
        ),
      ],
      nextCursor: 'next',
    );
  }
}
