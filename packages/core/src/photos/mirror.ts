const MIRRORED_HOSTS = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org']);
const COMMONS_PREFIX = '/wikipedia/commons/';

/**
 * Endereço da cópia de uma foto no nosso servidor. O caminho é o do próprio Wikimedia Commons, então
 * vale também para fotos de viagens antigas. O que o servidor não copia (capas com direitos
 * reservados, outros sites) e qualquer foto quando não há servidor (`base` vazia) fica como está.
 *
 * As mesmas regras estão em `servidor/tarefas/fotos.mjs`, conferidas juntas pelos testes de lá.
 */
export function mirroredPhotoUrl(url: string, base: string | null | undefined): string {
  if (!base) return url;
  try {
    const { protocol, hostname, pathname } = new URL(url);
    if (protocol !== 'https:' || !MIRRORED_HOSTS.has(hostname)) return url;
    if (!pathname.startsWith(COMMONS_PREFIX)) return url;
    return `${base.replace(/\/$/, '')}/commons/${pathname.slice(COMMONS_PREFIX.length)}`;
  } catch {
    return url;
  }
}
