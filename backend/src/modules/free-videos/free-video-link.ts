import { AppError } from '../../core/errors/app-error';

const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;
const longHosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);

export function parseYouTubeVideoId(value: string): string {
  const rawPath = /^https:\/\/[^/?#\\]+(\/[^?#\\]*)?/i.exec(value)?.[1];
  const url = URL.parse(value);
  if (url?.protocol === 'https:' && !url.username && !url.password && !url.port && rawPath === url.pathname) {
    const pieces = url.pathname.split('/');
    let id: string | null | undefined;
    if (url.hostname === 'youtu.be' && pieces.length === 2) id = pieces[1];
    if (longHosts.has(url.hostname)) {
      if (url.pathname === '/watch') id = url.searchParams.get('v');
      if (pieces.length === 3 && (pieces[1] === 'shorts' || pieces[1] === 'embed')) id = pieces[2];
    }
    if (id && videoIdPattern.test(id)) return id;
  }
  throw new AppError('YOUTUBE_URL_INVALID', 'A supported HTTPS YouTube video link is required', 422);
}
