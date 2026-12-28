import type { ModuleOptions } from '@nuxt/fonts';

type FontProviderFactory = Extract<
  NonNullable<ModuleOptions['providers']>[string],
  (options: any) => unknown
>;

// Google picks the font format from the user agent; this one gets variable .woff2 files.
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36';

/**
 * Google Fonts for @nuxt/fonts, .woff2 only.
 *
 * The built-in `google` provider (unifont 0.6) also bundles a 4 MB .woff file per weight that no
 * supported browser loads, and it drops the Chinese .woff2 files of the first weight in the list.
 */
export const googleWoff2: FontProviderFactory = () =>
  Object.assign(
    (ctx: Parameters<ReturnType<FontProviderFactory>>[0]) => ({
      async resolveFont(family: string, { weights }: { weights: string[] }) {
        const css = await ctx.storage.getItem(`google-woff2:${family}-${weights.join('-')}.json`, async () => {
          const axis = weights.map((weight) => weight.replace(' ', '..')).join(';');
          const response = await fetch(
            `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${axis}`,
            { headers: { 'user-agent': USER_AGENT } },
          );
          if (response.status === 400) return ''; // not a Google font
          if (!response.ok) throw new Error(`Google Fonts answered ${response.status} for ${family}`);
          return response.text();
        });

        const fonts = [...css.matchAll(/@font-face\s*{([^}]+)}/g)].map(([, face = '']) => {
          const read = (property: string) => face.match(new RegExp(`${property}:\\s*([^;]+)`))?.[1] ?? '';
          const [min = 400, max] = read('font-weight').split(' ').map(Number);
          return {
            src: [{ url: read('src').match(/url\(([^)]+)\)/)?.[1] ?? '', format: 'woff2' }],
            weight: max ? ([min, max] as [number, number]) : min,
            style: read('font-style'),
            unicodeRange: read('unicode-range').split(/,\s*/),
          };
        });
        return fonts.length ? { fonts } : undefined;
      },
    }),
    { _name: 'googleWoff2' }, // must match the key under `fonts.providers`
  );
