export interface NoteBlock {
  /** "SAQUE", "GORJETA"… já em minúsculas, quando o texto traz um rótulo */
  label: string | null;
  paragraphs: string[];
}

const LABEL = /(^|[.!?)]\s+|\n\s*)([A-ZÀ-Ý][A-ZÀ-Ý0-9 /&+-]{2,40}):\s+/g;
const PARAGRAPH_LENGTH = 260;

/** Siglas ("DCC") continuam em maiúsculas; palavras ("SAQUE") viram "Saque". */
function readableLabel(raw: string): string {
  const label = raw.trim();
  if (label.length <= 4 && !/[AEIOUÀ-Ý]/.test(label)) return label;
  return label.charAt(0) + label.slice(1).toLocaleLowerCase('pt-BR');
}

/** Quebra só em fim de frase de verdade: "R. Augusta" e "jan. de 2027" continuam juntos. */
function toParagraphs(text: string): string[] {
  const paragraphs: string[] = [];
  for (const line of text.split(/\n+/)) {
    const sentences = line
      .trim()
      .replace(/([a-zà-ÿ0-9)%]{4,}[.!?]) (?=[A-ZÀ-Ý0-9])/g, '$1\n')
      .split('\n');
    let current = '';
    for (const sentence of sentences) {
      if (current && current.length + sentence.length > PARAGRAPH_LENGTH) {
        paragraphs.push(current);
        current = sentence;
      } else {
        current = current ? `${current} ${sentence}` : sentence;
      }
    }
    if (current) paragraphs.push(current);
  }
  return paragraphs;
}

/**
 * As informações práticas dos guias chegam como um texto corrido de até 2.000 letras, com rótulos
 * em maiúsculas no meio. Aqui viram blocos curtos, sem mudar nenhuma palavra.
 */
export function splitGuideNotes(text: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  let label: string | null = null;
  let start = 0;
  const push = (end: number) => {
    const paragraphs = toParagraphs(text.slice(start, end));
    if (paragraphs.length > 0) blocks.push({ label, paragraphs });
  };
  for (const match of text.matchAll(LABEL)) {
    // O ponto final antes do rótulo pertence ao bloco anterior
    push(match.index + match[1]!.trimEnd().length);
    label = readableLabel(match[2]!);
    start = match.index + match[0].length;
  }
  push(text.length);
  return blocks;
}

/** Guias em construção trazem "não pesquisado": melhor não mostrar o assunto do que mostrar isso. */
export function researched(text: string | null | undefined): string | null {
  const value = text?.trim();
  return !value || /^n[ãa]o pesquisado\.?$/i.test(value) ? null : value;
}
