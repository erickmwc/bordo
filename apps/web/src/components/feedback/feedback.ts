import { commitOperations, undoManager, type Operation } from '@/db/mutations';

export interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel: string;
}

export interface ToastMessage {
  text: string;
  /** Ação que o botão "Desfazer" reverte; sem ela o aviso é só informativo */
  undoId: string | null;
  action?: { label: string; run: () => void };
}

interface FeedbackState {
  confirm: (ConfirmRequest & { resolve: (accepted: boolean) => void }) | null;
  toast: ToastMessage | null;
}

let state: FeedbackState = { confirm: null, toast: null };
const listeners = new Set<() => void>();

function setState(partial: Partial<FeedbackState>): void {
  state = { ...state, ...partial };
  for (const listener of listeners) listener();
}

export function getFeedbackState(): FeedbackState {
  return state;
}

export function subscribeFeedback(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Pergunta antes de uma ação que apaga ou substitui dados. Resolve `true` só se confirmada. */
export function confirmAction(request: ConfirmRequest): Promise<boolean> {
  state.confirm?.resolve(false);
  return new Promise((resolve) => setState({ confirm: { ...request, resolve } }));
}

export function answerConfirm(accepted: boolean): void {
  const pending = state.confirm;
  if (!pending) return;
  setState({ confirm: null });
  pending.resolve(accepted);
}

export function showToast(
  text: string,
  undoId: string | null = null,
  action?: ToastMessage['action'],
): void {
  setState({ toast: { text, undoId, action } });
}

export function dismissToast(): void {
  setState({ toast: null });
}

/** Apaga com aviso "Desfazer". Com `confirm`, pergunta antes (dados difíceis de refazer). */
export async function deleteWithFeedback(
  operations: Operation | readonly Operation[],
  options: { undoLabel: string; toast: string; confirm?: ConfirmRequest },
): Promise<boolean> {
  if (options.confirm && !(await confirmAction(options.confirm))) return false;
  const list = Array.isArray(operations) ? operations : [operations];
  await commitOperations(list as Operation[], { recordUndo: true, undoLabel: options.undoLabel });
  showToast(options.toast, undoManager.peekUndoId());
  return true;
}
