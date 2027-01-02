import { probeMedia } from './probe';

describe('FR-102 ffprobe metadata parsing', () => {
  it('FR-102 handles a complete rotated audio stream', async () => {
    const execute = jest.fn().mockResolvedValue({
      stdout: JSON.stringify({
        streams: [
          { codec_type: 'video', width: 720, height: 1280, side_data_list: [{ rotation: 90 }] },
          { codec_type: 'audio' },
        ],
        format: { duration: '4.5', tags: { major_brand: 'isom' } },
      }),
      stderr: '',
      code: 0,
    });
    await expect(probeMedia('source.mp4', execute)).resolves.toEqual({
      width: 1280,
      height: 720,
      hasAudio: true,
      durationSeconds: 4.5,
      majorBrand: 'isom',
      rotation: 90,
    });
  });

  it('FR-102 applies safe defaults when streams and format metadata are absent', async () => {
    const execute = jest.fn().mockResolvedValue({ stdout: '{}', stderr: '', code: 0 });
    await expect(probeMedia('empty.mp4', execute)).resolves.toEqual({
      width: 0,
      height: 0,
      hasAudio: false,
      durationSeconds: 0,
      majorBrand: undefined,
      rotation: 0,
    });
  });

  it('FR-102 ignores attached pictures and rejects malformed probe JSON', async () => {
    const execute = jest
      .fn()
      .mockResolvedValueOnce({
        stdout: JSON.stringify({
          streams: [
            { codec_type: 'video', width: 100, height: 100, disposition: { attached_pic: 1 } },
            { codec_type: 'audio' },
          ],
          format: { duration: '1' },
        }),
        stderr: '',
        code: 0,
      })
      .mockResolvedValueOnce({ stdout: 'not-json', stderr: '', code: 0 });
    await expect(probeMedia('cover.mp4', execute)).resolves.toMatchObject({ width: 0, height: 0 });
    await expect(probeMedia('broken.mp4', execute)).rejects.toThrow('invalid metadata');
  });
});
