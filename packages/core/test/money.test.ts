import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import {
  buildBalkans2027DemoTrip,
  calculateExchangeCostByPaymentMethod,
  calculateExpenseSplits,
  calculateLotEffectiveRate,
  calculateWeightedAverageLotRate,
  confirmExpenseWithStatement,
  consumeCurrencyLotsWeightedAverage,
  estimateExpenseConversion,
  resolveReferenceRate,
  settleBalances,
  type CurrencyLot,
  type Expense,
  type PaymentMethod,
} from '../src/index.js';

describe('money — conversão, tarifas, carteira de câmbio e acerto de contas', () => {
  it('resolve cotações cruzadas e paridades fixas ao Euro (BAM = 1.95583)', () => {
    const table = {
      base: 'EUR',
      rates: {
        BRL: '6.00',
        HUF: '400.00',
      },
    };

    const eurToBrl = resolveReferenceRate('EUR', 'BRL', table);
    expect(eurToBrl?.toFixed(2)).toBe('6.00');

    const bamToEur = resolveReferenceRate('BAM', 'EUR', table);
    expect(bamToEur?.toFixed(5)).toBe(new Decimal(1).div('1.95583').toFixed(5));

    const bamToBrl = resolveReferenceRate('BAM', 'BRL', table);
    expect(bamToBrl?.toFixed(4)).toBe(new Decimal('6.00').div('1.95583').toFixed(4));

    const hufToBrl = resolveReferenceRate('HUF', 'BRL', table);
    expect(hufToBrl?.toFixed(4)).toBe('0.0150');
  });

  it('estima gasto com tarifas percentuais (ex.: IOF + spread) e tarifa fixa', () => {
    const est = estimateExpenseConversion({
      originalAmount: '100',
      originalCurrency: 'EUR',
      billingCurrency: 'BRL',
      referenceRate: '6.00',
      feesPercent: '5.38',
      feesFixed: '2.50',
    });

    // 100 * 6 = 600; 5.38% de 600 = 32.28; + 2.50 = 634.78
    expect(new Decimal(est.amountCharged).toFixed(2)).toBe('634.78');
    expect(est.status).toBe('estimated');
    expect(est.rateSource).toBe('reference_estimate');
    expect(new Decimal(est.rateUsed).toFixed(4)).toBe('6.3478');
  });

  it('confirma gasto com valor real da fatura e calcula diferença percentual para a referência', () => {
    const confirmed = confirmExpenseWithStatement(
      '100',
      '612.60',
      'BRL',
      '6.00',
    );

    expect(new Decimal(confirmed.effectiveRate).toFixed(4)).toBe('6.1260');
    // (6.126 - 6.00) / 6.00 = 2.1%
    expect(new Decimal(confirmed.diffPercentVsReference!).toFixed(2)).toBe('2.10');
    expect(new Decimal(confirmed.extraCostOverReference!).toFixed(2)).toBe('12.60');
    expect(confirmed.conversion.status).toBe('confirmed');
    expect(confirmed.conversion.rateSource).toBe('card_statement');
  });

  it('calcula taxa efetiva de lote e consome dinheiro vivo pelo custo médio ponderado', () => {
    const rate1 = calculateLotEffectiveRate('3150', '500');
    expect(new Decimal(rate1).toFixed(2)).toBe('6.30');

    const lots: CurrencyLot[] = [
      {
        id: 'lot-1',
        createdAt: '2027-03-01T10:00:00Z',
        updatedAt: '2027-03-01T10:00:00Z',
        updatedBy: 'u1',
        deletedAt: null,
        fieldUpdatedAt: {},
        userId: 'u1',
        tripId: 't1',
        currency: 'EUR',
        amountPurchased: '500',
        amountRemaining: '500',
        totalPaid: '3150',
        paidCurrency: 'BRL',
        effectiveRate: '6.30',
        purchasedAt: '2027-03-01T10:00:00Z',
        notes: '',
      },
      {
        id: 'lot-2',
        createdAt: '2027-04-01T10:00:00Z',
        updatedAt: '2027-04-01T10:00:00Z',
        updatedBy: 'u1',
        deletedAt: null,
        fieldUpdatedAt: {},
        userId: 'u1',
        tripId: 't1',
        currency: 'EUR',
        amountPurchased: '500',
        amountRemaining: '500',
        totalPaid: '3050',
        paidCurrency: 'BRL',
        effectiveRate: '6.10',
        purchasedAt: '2027-04-01T10:00:00Z',
        notes: '',
      },
    ];

    const wallet = calculateWeightedAverageLotRate(lots, 'EUR', 'BRL');
    expect(new Decimal(wallet.totalRemaining).toFixed(2)).toBe('1000.00');
    expect(new Decimal(wallet.weightedAverageRate).toFixed(2)).toBe('6.20');

    const consumed = consumeCurrencyLotsWeightedAverage(lots, '200', 'EUR', 'BRL', '6.05');
    expect(new Decimal(consumed.conversion.amountCharged).toFixed(2)).toBe('1240.00');
    expect(new Decimal(consumed.conversion.rateUsed).toFixed(2)).toBe('6.20');
    expect(new Decimal(consumed.remainingShortfall).toFixed(2)).toBe('0.00');

    const after = calculateWeightedAverageLotRate(consumed.updatedLots, 'EUR', 'BRL');
    expect(new Decimal(after.totalRemaining).toFixed(2)).toBe('800.00');
    expect(new Decimal(after.weightedAverageRate).toFixed(2)).toBe('6.20');
  });

  it('divide contas por valor exato, percentual e cotas', () => {
    const byShares = calculateExpenseSplits('300', [
      { memberId: 'ana', mode: 'shares', value: '2' },
      { memberId: 'bruno', mode: 'shares', value: '1' },
    ]);
    expect(new Decimal(byShares['ana']!).toFixed(2)).toBe('200.00');
    expect(new Decimal(byShares['bruno']!).toFixed(2)).toBe('100.00');

    const byPercent = calculateExpenseSplits('250', [
      { memberId: 'ana', mode: 'percent', value: '60' },
      { memberId: 'bruno', mode: 'percent', value: '40' },
    ]);
    expect(new Decimal(byPercent['ana']!).toFixed(2)).toBe('150.00');
    expect(new Decimal(byPercent['bruno']!).toFixed(2)).toBe('100.00');
  });

  it('faz acerto de contas com o menor número de transferências', () => {
    // Ana pagou 300 dividido igualmente entre Ana, Bruno e Carla (100 cada)
    // Bruno pagou 60 dividido igualmente entre Ana, Bruno e Carla (20 cada)
    // Saldos: Ana +180, Bruno -60, Carla -120 -> 2 transferências (Carla->Ana 120, Bruno->Ana 60)
    const settlement = settleBalances([
      {
        paidBy: 'ana',
        baseAmount: '300',
        splits: [
          { memberId: 'ana', mode: 'shares', value: '1' },
          { memberId: 'bruno', mode: 'shares', value: '1' },
          { memberId: 'carla', mode: 'shares', value: '1' },
        ],
      },
      {
        paidBy: 'bruno',
        baseAmount: '60',
        splits: [
          { memberId: 'ana', mode: 'shares', value: '1' },
          { memberId: 'bruno', mode: 'shares', value: '1' },
          { memberId: 'carla', mode: 'shares', value: '1' },
        ],
      },
    ]);

    expect(settlement.netBalances['ana']).toBe('180.00');
    expect(settlement.netBalances['bruno']).toBe('-60.00');
    expect(settlement.netBalances['carla']).toBe('-120.00');
    expect(settlement.transfers).toEqual([
      { from: 'carla', to: 'ana', amount: '120.00' },
      { from: 'bruno', to: 'ana', amount: '60.00' },
    ]);
  });

  it('agrupa custo real do câmbio por meio de pagamento', () => {
    const methods: PaymentMethod[] = [
      {
        id: 'pm-card',
        createdAt: '2027-01-01T00:00:00Z',
        updatedAt: '2027-01-01T00:00:00Z',
        updatedBy: 'u1',
        deletedAt: null,
        fieldUpdatedAt: {},
        userId: 'u1',
        name: 'Cartão Crédito',
        type: 'credit_card',
        billingCurrency: 'BRL',
        defaultFeePercent: '5.38',
        defaultFeeFixed: '0',
        countryCode: 'BR',
      },
    ];
    const expenses: Expense[] = [
      {
        id: 'e1',
        createdAt: '2027-04-20T00:00:00Z',
        updatedAt: '2027-04-20T00:00:00Z',
        updatedBy: 'u1',
        deletedAt: null,
        fieldUpdatedAt: {},
        tripId: 't1',
        occurredAt: '2027-04-20T12:00:00Z',
        timeZone: 'Europe/Belgrade',
        description: 'Jantar',
        category: 'food',
        placeId: null,
        originalAmount: '100',
        originalCurrency: 'EUR',
        paymentMethodId: 'pm-card',
        paidBy: 'u1',
        splits: [],
        receiptDocumentId: null,
        conversion: {
          billingCurrency: 'BRL',
          rateUsed: '6.36',
          rateSource: 'card_statement',
          feesPercent: '5.38',
          feesFixed: '0',
          amountCharged: '636.00',
          status: 'confirmed',
          referenceRate: '6.00',
        },
      },
    ];

    const summary = calculateExchangeCostByPaymentMethod(expenses, methods);
    expect(summary).toHaveLength(1);
    expect(new Decimal(summary[0]!.exchangeOverhead).toFixed(2)).toBe('36.00');
    expect(new Decimal(summary[0]!.overheadPercent).toFixed(2)).toBe('6.00');
  });

  it('viagem demo Bálcãs 2027 inclui meios de pagamento, 1 lote de câmbio e gastos em EUR, HUF, PLN, CZK e RSD', () => {
    const demo = buildBalkans2027DemoTrip('u1', 'BRL');
    expect(demo.paymentMethods.length).toBeGreaterThanOrEqual(3);
    expect(demo.currencyLots).toHaveLength(1);
    expect(new Decimal(demo.currencyLots[0]!.amountPurchased).toFixed(2)).toBe('500.00');
    expect(new Decimal(demo.currencyLots[0]!.amountRemaining).toFixed(2)).toBe('455.00');

    const currencies = new Set(demo.expenses.map((e) => e.originalCurrency));
    expect(currencies.has('EUR')).toBe(true);
    expect(currencies.has('HUF')).toBe(true);
    expect(currencies.has('PLN')).toBe(true);
    expect(currencies.has('CZK')).toBe(true);
    expect(currencies.has('RSD')).toBe(true);

    expect(demo.expenses.some((e) => e.conversion.status === 'estimated')).toBe(true);
    expect(demo.expenses.some((e) => e.conversion.rateSource === 'card_statement')).toBe(true);
    expect(demo.expenses.some((e) => e.conversion.rateSource === 'currency_lot')).toBe(true);
  });
});
