import { OG_SIZE, wrbOgImage } from '@/lib/wrb/ogImage';

export const alt = 'Women’s World Rapid Championship 2026: the first four and their points';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image() {
  return wrbOgImage('rapid-women');
}
