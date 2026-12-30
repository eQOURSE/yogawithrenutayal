import type { Response } from 'express';
import { AppError } from '../../core/errors/app-error';
import { LocalDiskStorage } from './local-disk-storage';
import { StorageController } from './storage.controller';

describe('FR-100 local storage HTTP controller', () => {
  function response() {
    return {
      setHeader: jest.fn().mockReturnThis(),
      status: jest.fn().mockReturnThis(),
      end: jest.fn(),
    };
  }
  const asResponse = (value: ReturnType<typeof response>) => value as unknown as Response;

  it('FR-100 maps PUT failures and preserves application errors', async () => {
    const storage = { putSignedObject: jest.fn() } as unknown as LocalDiskStorage;
    const controller = new StorageController(storage);
    storage.putSignedObject = jest.fn().mockRejectedValue(new Error('STORAGE_PAYLOAD_TOO_LARGE'));
    await expect(controller.put('token', {} as never, asResponse(response()))).rejects.toMatchObject({
      status: 413,
    });
    storage.putSignedObject = jest.fn().mockRejectedValue(new Error('other'));
    await expect(controller.put('token', {} as never, asResponse(response()))).rejects.toMatchObject({
      status: 403,
    });
    storage.putSignedObject = jest.fn().mockRejectedValue(new AppError('X', 'x', 409));
    await expect(controller.put('token', {} as never, asResponse(response()))).rejects.toMatchObject({
      code: 'X',
    });
  });

  it('FR-100 streams full and ranged GETs with one prepared read', async () => {
    const stream = { pipe: jest.fn() };
    const storage = {
      prepareSignedRead: jest
        .fn()
        .mockResolvedValue({ size: 10, contentType: 'video/mp4', stream: jest.fn().mockReturnValue(stream) }),
    } as unknown as LocalDiskStorage;
    const controller = new StorageController(storage);
    const full = response();
    await controller.get('token', { headers: {} } as never, asResponse(full));
    expect(full.status).toHaveBeenCalledWith(200);
    const ranged = response();
    await controller.get('token', { headers: { range: 'bytes=2-4' } } as never, asResponse(ranged));
    expect(ranged.status).toHaveBeenCalledWith(206);
    expect(storage.prepareSignedRead).toHaveBeenCalledTimes(2);
  });

  it('FR-100 maps GET not-found, invalid-link and range failures', async () => {
    const storage = { prepareSignedRead: jest.fn() } as unknown as LocalDiskStorage;
    const controller = new StorageController(storage);
    storage.prepareSignedRead = jest.fn().mockRejectedValue(new Error('Not found'));
    await expect(
      controller.get('token', { headers: {} } as never, asResponse(response())),
    ).rejects.toMatchObject({
      status: 404,
    });
    storage.prepareSignedRead = jest.fn().mockRejectedValue(new Error('bad token'));
    await expect(
      controller.get('token', { headers: {} } as never, asResponse(response())),
    ).rejects.toMatchObject({
      status: 403,
    });
    storage.prepareSignedRead = jest
      .fn()
      .mockResolvedValue({ size: 10, contentType: 'video/mp4', stream: jest.fn() });
    await expect(
      controller.get('token', { headers: { range: 'bytes=x-y' } } as never, asResponse(response())),
    ).rejects.toMatchObject({ status: 416 });
    await expect(
      controller.get('token', { headers: { range: 'bytes=10-11' } } as never, asResponse(response())),
    ).rejects.toMatchObject({ status: 416 });
  });
});
