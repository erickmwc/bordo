/**
 * Cloudflare Email Worker — Projeto Bordo (Esqueleto)
 *
 * A implementação completa (parsing JSON-LD schema.org, templates determinísticos
 * e plano B opcional com LLM para extração de reservas enviadas por e-mail)
 * está planejada para a fase Pós-Viagem — consulte docs/ROADMAP.md.
 */

export interface Env {
  POCKETBASE_URL: string;
  INGEST_SECRET: string;
}

const worker: ExportedHandler<Env> = {
  async email(message: ForwardableEmailMessage, _env: Env, _ctx: ExecutionContext): Promise<void> {
    // Esqueleto intencional: apenas registra o recebimento nos logs do Worker.
    console.info('[bordo-email-worker] E-mail recebido (ingestão desabilitada nesta versão):', {
      from: message.from,
      to: message.to,
      size: message.rawSize,
    });
  },
};

export default worker;
