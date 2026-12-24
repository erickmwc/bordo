import { formatDistance } from '../intl/format.js';
import type { BookChapter, BookDay, BookPhoto, TripBook } from './build.js';
import { BOOK_CSS } from './styles.js';

/** Textos do livro, resolvidos por quem chama (o app usa `book.page.*` do pt-BR.json). */
export type BookText = (key: string, params?: Record<string, string | number>) => string;

/** O arquivo sai em pedaços para as fotos nunca virarem um texto gigante na memória do celular. */
export type BookPart = string | { photoId: string };

export interface BookRenderOptions {
  text: BookText;
  locale: string;
  /** Regras `@font-face` com as letras embutidas em base64 */
  fontCss: string;
  /** Largura e altura de cada foto reduzida */
  photoSizes: ReadonlyMap<string, { width: number; height: number }>;
  /** YYYY-MM-DD */
  generatedOn: string;
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Todo texto digitado pelo viajante passa por aqui antes de entrar no arquivo. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]!);
}

/** Linha em branco separa parágrafos; quebra simples é mantida. */
function paragraphs(value: string): string {
  return value
    .split(/\n\s*\n/)
    .filter((block) => block.trim())
    .map((block) => `<p>${escapeHtml(block.trim()).replace(/\r?\n/g, '<br>')}</p>`)
    .join('');
}

function formatBookDate(
  date: string,
  locale: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' },
): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  );
}

function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function renderTripBook(book: TripBook, options: BookRenderOptions): BookPart[] {
  const { text, locale, photoSizes } = options;
  const parts: BookPart[] = [];
  const add = (...items: BookPart[]) => parts.push(...items);
  const label = (key: string, params?: Record<string, string | number>) =>
    escapeHtml(text(key, params));

  const addPhotos = (photos: readonly BookPhoto[], context: string) => {
    if (photos.length === 0) return;
    add('<div class="photos">');
    for (const photo of photos) {
      const { width, height } = photoSizes.get(photo.id) ?? { width: 4, height: 3 };
      const ratio = Number((width / height).toFixed(4));
      const alt = photo.caption || text('photoAlt', { context });
      add(
        `<figure style="--r:${ratio}"><img width="${width}" height="${height}" decoding="async" alt="${escapeHtml(alt)}" src="`,
        { photoId: photo.id },
        `">${photo.caption ? `<figcaption>${escapeHtml(photo.caption)}</figcaption>` : ''}</figure>`,
      );
    }
    add('</div>');
  };

  const addDay = (day: BookDay) => {
    const date = formatBookDate(day.date, locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    add(
      '<section class="day"><header>',
      `<p class="eyebrow">${day.dayNumber ? `${label('dayNumber', { number: day.dayNumber })} · ` : ''}${escapeHtml(date)}</p>`,
      day.title ? `<h3>${escapeHtml(day.title)}</h3>` : '',
      '</header>',
      day.note ? `<div class="note">${paragraphs(day.note)}</div>` : '',
    );
    for (const step of day.steps) {
      const time =
        step.startTime === step.endTime ? step.startTime : `${step.startTime}–${step.endTime}`;
      add(
        `<article class="step"><p class="time">${escapeHtml(time)}</p><h4>${escapeHtml(step.title)}</h4>`,
        step.note ? `<div class="note">${paragraphs(step.note)}</div>` : '',
      );
      addPhotos(step.photos, step.title);
      add('</article>');
    }
    if (day.stops.length > 0) {
      const heading = label(day.steps.length > 0 ? 'alsoVisited' : 'visited');
      add(
        `<div class="stops"><h4>${heading}</h4><ul>`,
        ...day.stops.map((stop) => `<li>${escapeHtml(stop)}</li>`),
        '</ul></div>',
      );
    }
    // Sem este título, pareceriam ser da última parada
    if (day.photos.length > 0 && day.steps.length > 0) {
      add(`<h4 class="more-photos">${label('morePhotos')}</h4>`);
    }
    addPhotos(day.photos, date);
    add('</section>');
  };

  const chapterName = (chapter: BookChapter) => chapter.cityName ?? text('onTheRoad');
  const chapterDates = (chapter: BookChapter) => {
    const short: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
    const first = formatBookDate(chapter.days[0]!.date, locale, short);
    const last = formatBookDate(chapter.days.at(-1)!.date, locale, short);
    return first === last ? first : `${first} – ${last}`;
  };

  const title = escapeHtml(book.title);
  const period = `${formatBookDate(book.startDate, locale)} – ${formatBookDate(book.endDate, locale)}`;

  add(
    `<!DOCTYPE html>\n<html lang="${escapeHtml(locale)}">\n<head>\n<meta charset="utf-8">\n`,
    // Nada de fora pode ser carregado: o livro é só este arquivo, hoje e daqui a 20 anos
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">\n`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n',
    '<meta name="referrer" content="no-referrer">\n',
    `<title>${title}</title>\n<style>${options.fontCss}${BOOK_CSS}</style>\n</head>\n<body>\n`,
    `<header class="cover${book.coverPhotoId ? ' has-photo' : ''}">`,
  );
  if (book.coverPhotoId) add('<img alt="" src="', { photoId: book.coverPhotoId }, '">');
  add(
    `<div class="cover-text"><p class="eyebrow">${label('kicker')}</p><h1>${title}</h1><p>${escapeHtml(period)}</p></div></header>\n<main>\n`,
  );

  if (book.dedication) add(`<div class="dedication">${paragraphs(book.dedication)}</div>\n`);

  const { stats } = book;
  const numbers = [
    [stats.days, 'stats.days'],
    [stats.countries, 'stats.countries'],
    [stats.cities, 'stats.cities'],
    [stats.steps, 'stats.steps'],
    [stats.photos, 'stats.photos'],
  ] as const;
  const format = new Intl.NumberFormat(locale);
  const statItems = numbers
    .filter(([count]) => count > 0)
    .map(([count, key]) => [format.format(count), label(key, { count })]);
  if (stats.distanceKm >= 0.1) {
    statItems.push([escapeHtml(formatDistance(stats.distanceKm, 'km', locale)), label('stats.distance')]);
  }
  add(
    '<ul class="stats">',
    ...statItems.map(([value, name]) => `<li><strong>${value}</strong> <span>${name}</span></li>`),
    '</ul>\n',
  );

  if (book.chapters.length > 1) {
    add(`<nav class="contents"><h2>${label('contents')}</h2><ol>`);
    book.chapters.forEach((chapter, i) =>
      add(
        `<li><a href="#c${i + 1}"><span>${escapeHtml(chapterName(chapter))}</span><small>${escapeHtml(chapterDates(chapter))}</small></a></li>`,
      ),
    );
    add('</ol></nav>\n');
  }

  book.chapters.forEach((chapter, i) => {
    const country = chapter.countryCode ? countryName(chapter.countryCode, locale) : '';
    add(
      `<section class="chapter" id="c${i + 1}"><header><p class="eyebrow">${escapeHtml([country, chapterDates(chapter)].filter(Boolean).join(' · '))}</p>`,
      `<h2>${escapeHtml(chapterName(chapter))}</h2></header>`,
    );
    chapter.days.forEach(addDay);
    add('</section>\n');
  });

  add(
    `</main>\n<footer>${label('madeWith', { date: formatBookDate(options.generatedOn, locale) })}</footer>\n</body>\n</html>\n`,
  );
  return parts;
}
