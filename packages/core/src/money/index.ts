import Decimal from 'decimal.js';
import { FIXED_EUR_PEGS } from '../config.js';
import type {
  CurrencyLot,
  Expense,
  ExpenseConversion,
  ExpenseSplit,
  LotConsumption,
  PaymentMethod,
} from '../schemas/entities.js';

// Precisão alta para cálculos intermediários; arredondamento acontece só na exibição
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export interface ReferenceRatesTable {
  /** Moeda base das cotações (padrão Frankfurter: 'EUR'). */
  base: string;
  /** Mapa: 1 `base` = X `currency` (ex.: { BRL: '6.10', HUF: '410.50' }). */
  rates: Record<string, string>;
}

/**
 * Resolve a taxa de referência: quanto vale 1 unidade de `from` na moeda `to`.
 * Suporta moeda igual, tabela Frankfurter (via base EUR) e paridades fixas ao EUR (ex.: BAM = 1.95583).
 */
export function resolveReferenceRate(
  fromCurrency: string,
  toCurrency: string,
  table: ReferenceRatesTable,
): Decimal | null {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return new Decimal(1);

  const base = table.base.toUpperCase();

  const rateFromBase = (code: string): Decimal | null => {
    if (code === base) return new Decimal(1);
    const direct = table.rates[code];
    if (direct !== undefined) return new Decimal(direct);
    // Se a base for EUR (ou tivermos taxa EUR na tabela), aplicar paridades fixas ao EUR
    const peg = FIXED_EUR_PEGS[code];
    if (peg !== undefined) {
      if (base === 'EUR') return new Decimal(peg);
      const eurFromBase = table.rates['EUR'];
      if (eurFromBase !== undefined) {
        return new Decimal(eurFromBase).mul(new Decimal(peg));
      }
    }
    return null;
  };

  const rFrom = rateFromBase(from);
  const rTo = rateFromBase(to);
  if (!rFrom || !rTo || rFrom.isZero()) return null;

  // 1 base = rFrom `from` e 1 base = rTo `to` => 1 `from` = (rTo / rFrom) `to`
  return rTo.div(rFrom);
}

export interface EstimateConversionInput {
  originalAmount: string;
  originalCurrency: string;
  billingCurrency: string;
  /** Taxa 1 originalCurrency = X billingCurrency */
  referenceRate: string;
  feesPercent?: string;
  feesFixed?: string;
}

/**
 * Estima o valor cobrado na moeda do meio de pagamento usando a cotação de referência
 * somada às tarifas percentuais (ex.: IOF + spread) e fixas do meio de pagamento.
 */
export function estimateExpenseConversion(input: EstimateConversionInput): ExpenseConversion {
  const original = new Decimal(input.originalAmount);
  const refRate = new Decimal(input.referenceRate);
  const feesPercent = new Decimal(input.feesPercent ?? '0');
  const feesFixed = new Decimal(input.feesFixed ?? '0');

  const baseCharged = original.mul(refRate);
  const percentFeeAmount = baseCharged.mul(feesPercent).div(100);
  const amountCharged = baseCharged.plus(percentFeeAmount).plus(feesFixed);

  // Taxa efetiva incluindo tarifas (para transparência)
  const effectiveRate = original.isZero() ? refRate : amountCharged.div(original);

  return {
    billingCurrency: input.billingCurrency.toUpperCase(),
    rateUsed: effectiveRate.toFixed(),
    rateSource: 'reference_estimate',
    feesPercent: feesPercent.toFixed(),
    feesFixed: feesFixed.toFixed(),
    amountCharged: amountCharged.toFixed(),
    status: 'estimated',
    referenceRate: refRate.toFixed(),
  };
}

export interface StatementConfirmationResult {
  conversion: ExpenseConversion;
  /** Taxa efetiva real: amountCharged / originalAmount */
  effectiveRate: string;
  /** Diferença percentual sobre a cotação de referência (ex.: "2.10" = +2,1% acima da referência). */
  diffPercentVsReference: string | null;
  /** Custo extra total pago acima da cotação de referência pura (na moeda de cobrança). */
  extraCostOverReference: string | null;
}

/**
 * Confirma um gasto quando a fatura chega com o valor real cobrado (`amountCharged`).
 * Calcula a taxa efetiva real e o quanto o usuário pagou acima/abaixo da cotação de referência.
 */
export function confirmExpenseWithStatement(
  originalAmount: string,
  amountCharged: string,
  billingCurrency: string,
  referenceRate: string | null,
  feesPercent = '0',
  feesFixed = '0',
): StatementConfirmationResult {
  const original = new Decimal(originalAmount);
  const charged = new Decimal(amountCharged);
  if (original.lte(0)) {
    throw new Error('Valor original do gasto deve ser maior que zero');
  }

  const effectiveRate = charged.div(original);
  let diffPercentVsReference: string | null = null;
  let extraCostOverReference: string | null = null;

  if (referenceRate !== null) {
    const ref = new Decimal(referenceRate);
    if (ref.gt(0)) {
      const pureReferenceCost = original.mul(ref);
      const extra = charged.minus(pureReferenceCost);
      const diffPct = effectiveRate.minus(ref).div(ref).mul(100);
      diffPercentVsReference = diffPct.toFixed();
      extraCostOverReference = extra.toFixed();
    }
  }

  const conversion: ExpenseConversion = {
    billingCurrency: billingCurrency.toUpperCase(),
    rateUsed: effectiveRate.toFixed(),
    rateSource: 'card_statement',
    feesPercent,
    feesFixed,
    amountCharged: charged.toFixed(),
    status: 'confirmed',
    referenceRate,
  };

  return {
    conversion,
    effectiveRate: effectiveRate.toFixed(),
    diffPercentVsReference,
    extraCostOverReference,
  };
}

/**
 * Calcula a taxa efetiva de uma compra de moeda (lote): totalPaid / amountPurchased.
 * Ex.: 3150 BRL / 500 EUR = 6.30 BRL por EUR.
 */
export function calculateLotEffectiveRate(totalPaid: string, amountPurchased: string): string {
  const paid = new Decimal(totalPaid);
  const purchased = new Decimal(amountPurchased);
  if (purchased.lte(0)) {
    throw new Error('Quantidade comprada deve ser maior que zero');
  }
  return paid.div(purchased).toFixed();
}

export interface WalletBalanceSummary {
  currency: string;
  paidCurrency: string;
  totalRemaining: string;
  weightedAverageRate: string;
}

/**
 * Calcula o saldo disponível e o custo médio ponderado de uma carteira de lotes
 * para uma moeda (filtrando lotes com saldo > 0).
 */
export function calculateWeightedAverageLotRate(
  lots: readonly Pick<CurrencyLot, 'currency' | 'paidCurrency' | 'amountRemaining' | 'effectiveRate'>[],
  currency: string,
  paidCurrency: string,
): WalletBalanceSummary {
  const targetCur = currency.toUpperCase();
  const targetPaid = paidCurrency.toUpperCase();

  let totalUnits = new Decimal(0);
  let totalValuePaid = new Decimal(0);

  for (const lot of lots) {
    if (lot.currency.toUpperCase() !== targetCur) continue;
    if (lot.paidCurrency.toUpperCase() !== targetPaid) continue;
    const rem = new Decimal(lot.amountRemaining);
    if (rem.lte(0)) continue;
    const rate = new Decimal(lot.effectiveRate);
    totalUnits = totalUnits.plus(rem);
    totalValuePaid = totalValuePaid.plus(rem.mul(rate));
  }

  const weightedAverageRate = totalUnits.gt(0)
    ? totalValuePaid.div(totalUnits)
    : new Decimal(0);

  return {
    currency: targetCur,
    paidCurrency: targetPaid,
    totalRemaining: totalUnits.toFixed(),
    weightedAverageRate: weightedAverageRate.toFixed(),
  };
}

export interface ConsumeLotsResult {
  updatedLots: CurrencyLot[];
  /** Quanto saiu de cada lote (gravado no gasto para poder devolver depois) */
  consumptions: LotConsumption[];
  conversion: ExpenseConversion;
  remainingShortfall: string;
}

/**
 * Consome um gasto em dinheiro vivo a partir da carteira de câmbio pelo custo médio
 * ponderado dos lotes disponíveis daquela moeda (abatendo o saldo proporcionalmente ou FIFO).
 * Aqui calculamos o custo do gasto pelo custo médio ponderado atual dos lotes disponíveis
 * e abatemos proporcionalmente ao saldo de cada lote (mantendo o custo médio invariante).
 */
export function consumeCurrencyLotsWeightedAverage(
  lots: readonly CurrencyLot[],
  spendAmount: string,
  currency: string,
  paidCurrency: string,
  referenceRate: string | null = null,
): ConsumeLotsResult {
  const spend = new Decimal(spendAmount);
  const summary = calculateWeightedAverageLotRate(lots, currency, paidCurrency);
  const available = new Decimal(summary.totalRemaining);
  const avgRate = new Decimal(summary.weightedAverageRate);

  if (available.lte(0) || spend.lte(0)) {
    return {
      updatedLots: [...lots],
      consumptions: [],
      conversion: {
        billingCurrency: paidCurrency.toUpperCase(),
        rateUsed: '0',
        rateSource: 'currency_lot',
        feesPercent: '0',
        feesFixed: '0',
        amountCharged: '0',
        status: 'confirmed',
        referenceRate,
      },
      remainingShortfall: spend.toFixed(),
    };
  }

  const consumed = Decimal.min(spend, available);
  const shortfall = spend.minus(consumed);
  const ratio = consumed.div(available);

  const consumptions: LotConsumption[] = [];
  const updatedLots = lots.map((lot) => {
    if (
      lot.currency.toUpperCase() !== currency.toUpperCase() ||
      lot.paidCurrency.toUpperCase() !== paidCurrency.toUpperCase()
    ) {
      return lot;
    }
    const rem = new Decimal(lot.amountRemaining);
    if (rem.lte(0)) return lot;
    const deducted = rem.mul(ratio);
    const nextRem = Decimal.max(new Decimal(0), rem.minus(deducted));
    consumptions.push({ lotId: lot.id, amount: rem.minus(nextRem).toFixed() });
    return {
      ...lot,
      amountRemaining: nextRem.toFixed(),
    };
  });

  const amountCharged = consumed.mul(avgRate);

  return {
    updatedLots,
    consumptions,
    conversion: {
      billingCurrency: paidCurrency.toUpperCase(),
      rateUsed: avgRate.toFixed(),
      rateSource: 'currency_lot',
      feesPercent: '0',
      feesFixed: '0',
      amountCharged: amountCharged.toFixed(),
      status: 'confirmed',
      referenceRate,
    },
    remainingShortfall: shortfall.toFixed(),
  };
}

/**
 * Devolve aos lotes o dinheiro vivo consumido por um gasto que está sendo apagado ou editado.
 *
 * Gastos antigos não guardavam de quais lotes saiu o dinheiro. Para eles, o total consumido é
 * reconstruído pela conversão (valor cobrado ÷ custo médio) e devolvido proporcionalmente ao que
 * falta em cada lote compatível, sem nunca passar da quantia comprada.
 */
export function restoreCurrencyLots(
  lots: readonly CurrencyLot[],
  expense: Pick<Expense, 'originalCurrency' | 'paidBy' | 'conversion' | 'lotConsumptions'>,
): CurrencyLot[] {
  if (expense.lotConsumptions) {
    const byLot = new Map(expense.lotConsumptions.map((c) => [c.lotId, new Decimal(c.amount)]));
    return lots.map((lot) => {
      const back = byLot.get(lot.id);
      if (!back) return lot;
      const next = Decimal.min(lot.amountPurchased, new Decimal(lot.amountRemaining).plus(back));
      return { ...lot, amountRemaining: next.toFixed() };
    });
  }

  if (expense.conversion.rateSource !== 'currency_lot') return [...lots];
  const rate = new Decimal(expense.conversion.rateUsed);
  if (rate.lte(0)) return [...lots];
  const consumed = new Decimal(expense.conversion.amountCharged).div(rate);

  const missingIn = (lot: CurrencyLot): Decimal =>
    lot.currency.toUpperCase() === expense.originalCurrency.toUpperCase() &&
    lot.paidCurrency.toUpperCase() === expense.conversion.billingCurrency.toUpperCase() &&
    lot.userId === expense.paidBy
      ? Decimal.max(0, new Decimal(lot.amountPurchased).minus(lot.amountRemaining))
      : new Decimal(0);

  const totalMissing = lots.reduce((acc, lot) => acc.plus(missingIn(lot)), new Decimal(0));
  if (totalMissing.lte(0)) return [...lots];
  const ratio = Decimal.min(1, consumed.div(totalMissing));

  return lots.map((lot) => {
    const missing = missingIn(lot);
    if (missing.lte(0)) return lot;
    const next = new Decimal(lot.amountRemaining).plus(missing.mul(ratio));
    // Divisões deixam resíduos na última casa; 10 casas bastam e evitam "454,9999…"
    return { ...lot, amountRemaining: next.toDecimalPlaces(10).toFixed() };
  });
}

export interface SplitValidation {
  valid: boolean;
  /** Soma informada, na mesma unidade do alvo */
  sum: string;
  /** Total do gasto (valor exato), 100 (percentual) ou `null` (cotas: qualquer soma positiva) */
  expected: string | null;
}

/** Confere se a divisão fecha com o total antes de gravar o gasto (tolerância de 1 centavo). */
export function validateExpenseSplits(
  totalAmount: string,
  splits: readonly ExpenseSplit[],
): SplitValidation {
  const sum = splits.reduce((acc, s) => acc.plus(s.value), new Decimal(0));
  const mode = splits[0]?.mode;
  if (mode !== 'exact' && mode !== 'percent') {
    return { valid: splits.length === 0 || sum.gt(0), sum: sum.toFixed(), expected: null };
  }
  const expected = mode === 'exact' ? new Decimal(totalAmount) : new Decimal(100);
  return {
    valid: sum.minus(expected).abs().lte('0.01'),
    sum: sum.toFixed(),
    expected: expected.toFixed(),
  };
}

/**
 * Calcula quanto cada membro deve de um valor total (na moeda base da viagem),
 * aceitando divisão por valor exato (`exact`), percentual (`percent`) ou cotas (`shares`).
 *
 * As partes sempre somam o total. Valores exatos são digitados na moeda do gasto, mas o total pode
 * chegar aqui em outra moeda e com outra cotação; por isso valem como proporção.
 */
export function calculateExpenseSplits(
  totalAmount: string,
  splits: readonly ExpenseSplit[],
): Record<string, string> {
  const total = new Decimal(totalAmount);
  if (splits.length === 0) return {};

  const result: Record<string, Decimal> = {};

  let weightTotal = new Decimal(0);
  for (const s of splits) weightTotal = weightTotal.plus(s.value);

  if (weightTotal.gt(0)) {
    for (const s of splits) {
      const share = total.mul(s.value).div(weightTotal);
      result[s.memberId] = (result[s.memberId] ?? new Decimal(0)).plus(share);
    }
  }

  const out: Record<string, string> = {};
  for (const [memberId, val] of Object.entries(result)) {
    out[memberId] = val.toFixed();
  }
  return out;
}

export interface SettlementTransfer {
  from: string;
  to: string;
  amount: string;
}

export interface GroupExpenseForSettlement {
  paidBy: string;
  /** Valor total já convertido na moeda base da viagem */
  baseAmount: string;
  splits: readonly ExpenseSplit[];
}

/**
 * Calcula o acerto de contas na moeda base pelo menor número de transferências.
 * Saldo positivo = pessoa pagou a mais (credor); saldo negativo = pessoa deve (devedor).
 */
export function settleBalances(
  expenses: readonly GroupExpenseForSettlement[],
  decimalPlaces = 2,
): {
  netBalances: Record<string, string>;
  transfers: SettlementTransfer[];
} {
  const balances = new Map<string, Decimal>();

  const addBalance = (memberId: string, delta: Decimal) => {
    balances.set(memberId, (balances.get(memberId) ?? new Decimal(0)).plus(delta));
  };

  for (const exp of expenses) {
    const total = new Decimal(exp.baseAmount);
    addBalance(exp.paidBy, total);
    const owed = calculateExpenseSplits(exp.baseAmount, exp.splits);
    for (const [memberId, amountStr] of Object.entries(owed)) {
      addBalance(memberId, new Decimal(amountStr).neg());
    }
  }

  const epsilon = new Decimal(1).div(new Decimal(10).pow(decimalPlaces + 2));
  const creditors: Array<{ id: string; amount: Decimal }> = [];
  const debtors: Array<{ id: string; amount: Decimal }> = [];
  const netBalances: Record<string, string> = {};

  for (const [id, bal] of balances.entries()) {
    netBalances[id] = bal.toDecimalPlaces(decimalPlaces).toFixed(decimalPlaces);
    if (bal.gt(epsilon)) {
      creditors.push({ id, amount: bal });
    } else if (bal.lt(epsilon.neg())) {
      debtors.push({ id, amount: bal.abs() });
    }
  }

  // Ordenar do maior para o menor para minimizar o número de transferências
  creditors.sort((a, b) => b.amount.cmp(a.amount) || (a.id < b.id ? -1 : 1));
  debtors.sort((a, b) => b.amount.cmp(a.amount) || (a.id < b.id ? -1 : 1));

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i]!;
    const creditor = creditors[j]!;
    const pay = Decimal.min(debtor.amount, creditor.amount);

    if (pay.gt(epsilon)) {
      transfers.push({
        from: debtor.id,
        to: creditor.id,
        amount: pay.toDecimalPlaces(decimalPlaces).toFixed(decimalPlaces),
      });
    }

    debtor.amount = debtor.amount.minus(pay);
    creditor.amount = creditor.amount.minus(pay);

    if (debtor.amount.lte(epsilon)) i++;
    if (creditor.amount.lte(epsilon)) j++;
  }

  return { netBalances, transfers };
}

export interface PaymentMethodExchangeCost {
  paymentMethodId: string;
  paymentMethodName: string;
  billingCurrency: string;
  totalCharged: string;
  totalAtReference: string;
  /** Quanto custou o câmbio (totalCharged - totalAtReference) */
  exchangeOverhead: string;
  /** Overhead percentual médio sobre a referência */
  overheadPercent: string;
  expenseCount: number;
}

/**
 * Agrupa o custo real do câmbio (tarifas + spread acima da referência) por meio de pagamento,
 * para o viajante descobrir qual cartão compensou mais.
 */
export function calculateExchangeCostByPaymentMethod(
  expenses: readonly Expense[],
  paymentMethods: readonly PaymentMethod[],
): PaymentMethodExchangeCost[] {
  const methodMap = new Map(paymentMethods.map((m) => [m.id, m]));
  const buckets = new Map<
    string,
    {
      name: string;
      billingCurrency: string;
      charged: Decimal;
      atRef: Decimal;
      count: number;
    }
  >();

  for (const exp of expenses) {
    if (exp.deletedAt) continue;
    if (!exp.conversion.referenceRate) continue;

    const methodId = exp.paymentMethodId ?? 'unassigned';
    const method = exp.paymentMethodId ? methodMap.get(exp.paymentMethodId) : undefined;
    const key = `${methodId}:${exp.conversion.billingCurrency}`;

    const entry = buckets.get(key) ?? {
      name: method?.name ?? 'Sem meio de pagamento',
      billingCurrency: exp.conversion.billingCurrency,
      charged: new Decimal(0),
      atRef: new Decimal(0),
      count: 0,
    };

    const orig = new Decimal(exp.originalAmount);
    const refRate = new Decimal(exp.conversion.referenceRate);
    entry.charged = entry.charged.plus(new Decimal(exp.conversion.amountCharged));
    entry.atRef = entry.atRef.plus(orig.mul(refRate));
    entry.count += 1;

    buckets.set(key, entry);
  }

  const out: PaymentMethodExchangeCost[] = [];
  for (const [key, b] of buckets.entries()) {
    const paymentMethodId = key.split(':')[0] ?? 'unassigned';
    const overhead = b.charged.minus(b.atRef);
    const pct = b.atRef.gt(0) ? overhead.div(b.atRef).mul(100) : new Decimal(0);
    out.push({
      paymentMethodId,
      paymentMethodName: b.name,
      billingCurrency: b.billingCurrency,
      totalCharged: b.charged.toFixed(),
      totalAtReference: b.atRef.toFixed(),
      exchangeOverhead: overhead.toFixed(),
      overheadPercent: pct.toFixed(),
      expenseCount: b.count,
    });
  }

  return out;
}
