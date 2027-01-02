import 'package:yoga_with_renu_tayal/core/network/api_client.dart';

final class FreeVideoRemoteSource {
  const FreeVideoRemoteSource(this._api);

  final ApiClient _api;

  Future<Map<String, dynamic>> list({
    String? query,
    String? categoryId,
    String? cursor,
  }) async {
    final response = await _api.get<Map<String, dynamic>>(
      '/free-videos',
      queryParameters: {
        'limit': 20,
        'q': ?query,
        'categoryId': ?categoryId,
        'cursor': ?cursor,
      },
    );
    return response.data!;
  }

  Future<List<dynamic>> categories() async {
    final response = await _api.get<List<dynamic>>('/free-videos/categories');
    return response.data!;
  }

  Future<Map<String, dynamic>> detail(String id) async {
    final response = await _api.get<Map<String, dynamic>>(
      '/free-videos/${Uri.encodeComponent(id)}',
    );
    return response.data!;
  }
}
