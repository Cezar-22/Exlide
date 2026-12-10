import type { AppConfig } from '../../config.ts';
import type { ImageSearchProvider } from '../../core/providers.ts';
import { OpenverseProvider } from './openverse.ts';
import { WikimediaProvider } from './wikimedia.ts';

/** Picks the stock-image service from IMAGE_PROVIDER; null = no pictures on slides. */
export function createImageProvider(config: AppConfig): ImageSearchProvider | null {
  switch (config.imageProvider) {
    case 'wikimedia':
      return new WikimediaProvider();
    case 'openverse':
      return new OpenverseProvider();
    case 'none':
      return null;
  }
}
