import type { Page } from 'playwright';
import sharp from 'sharp';

export interface Screenshot {
  jpeg: Buffer;
  width: number;
  height: number;
}

/** Viewport screenshot as JPEG quality 70, at most 1280 px wide (section 5.2). */
export async function captureScreenshot(page: Page): Promise<Screenshot> {
  const png = await page.screenshot({ type: 'png', scale: 'device', timeout: 20_000 });
  const { data, info } = await sharp(png)
    .resize({ width: 1280, height: 1600, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 70 })
    .toBuffer({ resolveWithObject: true });
  return { jpeg: data, width: info.width, height: info.height };
}
