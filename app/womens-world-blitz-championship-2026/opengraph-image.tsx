import { OG_SIZE, wrbOgImage } from '@/lib/wrb/ogImage';

export const alt = 'Women’s World Blitz Championship 2026: the final and its score';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image() {
  return wrbOgImage('blitz-women');
}
