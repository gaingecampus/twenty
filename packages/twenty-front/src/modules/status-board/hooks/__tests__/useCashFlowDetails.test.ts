import { renderHook } from '@testing-library/react';
import { useAggregateRecords } from '@/object-record/hooks/useAggregateRecords';
import { useFindManyRecords } from '@/object-record/hooks/useFindManyRecords';
import { useCashFlowDetails } from '@/status-board/hooks/useCashFlowDetails';
import { FIELD_FOR_TOTAL_COUNT_AGGREGATE_OPERATION as TOTAL } from 'twenty-shared/constants';

jest.mock('@/object-record/hooks/useAggregateRecords', () => ({
  useAggregateRecords: jest.fn(),
}));
jest.mock('@/object-record/hooks/useFindManyRecords', () => ({
  useFindManyRecords: jest.fn(),
}));

describe('cash flow detail sources', () => {
  const refetch = jest.fn().mockResolvedValue({});
  let missingBank = false;
  let conflictingBank = false;
  let invalidCount = 0;
  let sum = '125000000';
  afterEach(() => jest.useRealTimers());

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-10-27T15:00:00Z'));
    missingBank = false;
    conflictingBank = false;
    invalidCount = 0;
    sum = '125000000';
    (useFindManyRecords as jest.Mock).mockImplementation(({ filter }) => ({
      records:
        missingBank && filter.bankKey.eq === 'nh'
          ? []
          : [
              {
                id: 'latest',
                transactionAt: '2026-10-28T00:00:00Z',
                balance: { amountMicros: '100000000', currencyCode: 'KRW' },
              },
              {
                id: 'previous',
                transactionAt: conflictingBank
                  ? '2026-10-28T00:00:00Z'
                  : '2026-10-27T00:00:00Z',
                balance: { amountMicros: '50000000', currencyCode: 'KRW' },
              },
            ],
      loading: false,
      error: undefined,
      pageInfo: { hasNextPage: false },
      refetch,
    }));
    (useAggregateRecords as jest.Mock).mockImplementation(
      ({ recordGqlFieldsAggregate }) => ({
        data: {
          [TOTAL]: {
            COUNT: recordGqlFieldsAggregate.outstandingAmount
              ? 1500
              : invalidCount,
          },
          outstandingAmount: { SUM: sum },
        },
        loading: false,
        error: undefined,
        refetch,
      }),
    );
  });
  it('uses retained bank balances and the latest receipt backup for drilldown', () => {
    const { result, rerender } = renderHook(() =>
      useCashFlowDetails('backup-a'),
    );
    expect(result.current.banks.map((bank) => bank.amount)).toEqual([
      100, 100, 100,
    ]);
    expect(result.current.incomingAmount).toBe(125);
    expect(useAggregateRecords).toHaveBeenCalledWith(
      expect.objectContaining({ filter: result.current.filters.receipts }),
    );
    expect(result.current.filters.receipts).toEqual({
      and: [
        { sourceHash: { eq: 'backup-a' } },
        { inclusionStatus: { eq: '포함' } },
        { expectedDate: { lte: '2026-10-31' } },
      ],
    });
    expect(result.current.filters.transactions).toEqual({
      bankKey: { in: ['shinhan', 'kb', 'nh'] },
    });
    expect(useFindManyRecords).toHaveBeenCalledWith(
      expect.objectContaining({
        limit: 100,
        orderBy: [{ transactionAt: 'DescNullsLast' }, { id: 'AscNullsLast' }],
        recordGqlFields: expect.objectContaining({
          incomingAmount: { amountMicros: true, currencyCode: true },
          outgoingAmount: { amountMicros: true, currencyCode: true },
        }),
      }),
    );
    sum = '225000000';
    rerender();
    expect(result.current.incomingAmount).toBe(225);
  });
  it('does not replace missing bank data with zero', () => {
    missingBank = true;
    expect(
      renderHook(() => useCashFlowDetails('backup-a')).result.current.banks[2]
        .amount,
    ).toBeNull();
  });
  it('keeps prior-month unpaid receipts at December rollover and excludes later or inactive backups', () => {
    jest.setSystemTime(new Date('2026-11-30T15:00:00Z'));
    const receipts = [
      { date: '2026-09-30', amount: 10, hash: 'backup-a', status: '포함' },
      { date: '2026-11-30', amount: 20, hash: 'backup-a', status: '포함' },
      { date: '2026-12-31', amount: 30, hash: 'backup-a', status: '포함' },
      { date: '2027-01-01', amount: 40, hash: 'backup-a', status: '포함' },
      { date: '2026-12-31', amount: 50, hash: 'backup-a', status: '중복 제외' },
      { date: '2026-12-31', amount: 60, hash: 'old-backup', status: '포함' },
    ];
    (useAggregateRecords as jest.Mock).mockImplementation(
      ({ filter, recordGqlFieldsAggregate }) => {
        if (!recordGqlFieldsAggregate.outstandingAmount) {
          return { data: { [TOTAL]: { COUNT: 0 } }, loading: false, refetch };
        }
        const selected = receipts.filter((receipt) =>
          filter.and.every(
            (condition: Record<string, Record<string, string>>) => {
              if (condition.sourceHash !== undefined)
                return receipt.hash === condition.sourceHash.eq;
              if (condition.inclusionStatus !== undefined)
                return receipt.status === condition.inclusionStatus.eq;
              if (condition.expectedDate?.gte)
                return receipt.date >= condition.expectedDate.gte;
              if (condition.expectedDate?.lte)
                return receipt.date <= condition.expectedDate.lte;
              return false;
            },
          ),
        );
        return {
          data: {
            [TOTAL]: { COUNT: selected.length },
            outstandingAmount: {
              SUM: selected.reduce(
                (total, receipt) => total + receipt.amount * 1_000_000,
                0,
              ),
            },
          },
          loading: false,
          refetch,
        };
      },
    );
    const { result } = renderHook(() => useCashFlowDetails('backup-a'));
    expect(result.current.incomingAmount).toBe(60);
    expect(result.current.filters.receipts).toEqual({
      and: [
        { sourceHash: { eq: 'backup-a' } },
        { inclusionStatus: { eq: '포함' } },
        { expectedDate: { lte: '2026-12-31' } },
      ],
    });
  });
  it('keeps the last retained balance when a bank has no current-month transactions', () => {
    (useFindManyRecords as jest.Mock).mockReturnValue({
      records: [
        {
          id: 'retained-september-transaction',
          transactionAt: '2026-09-30T00:00:00Z',
          balance: { amountMicros: '100000000', currencyCode: 'KRW' },
        },
      ],
      loading: false,
      pageInfo: { hasNextPage: false },
      refetch,
    });
    const { result } = renderHook(() => useCashFlowDetails('october-backup'));
    expect(result.current.banks[0].amount).toBe(100);
    expect(result.current.banks[0].date).toBe('2026-09-30T00:00:00Z');
    expect(useFindManyRecords).toHaveBeenCalledWith(
      expect.objectContaining({ filter: { bankKey: { eq: 'shinhan' } } }),
    );
  });
  it('rejects conflicting balances at the latest timestamp', () => {
    conflictingBank = true;
    expect(
      renderHook(() => useCashFlowDetails('backup-a')).result.current.banks[0]
        .amount,
    ).toBeNull();
  });
  it('resolves simultaneous withdrawals and preserves their original timestamp', () => {
    (useFindManyRecords as jest.Mock).mockReturnValue({
      records: [
        {
          id: 'last-withdrawal',
          transactionAt: '2026-11-01T22:40:45Z',
          balance: { amountMicros: '22003603000000', currencyCode: 'KRW' },
          incomingAmount: { amountMicros: '0', currencyCode: 'KRW' },
          outgoingAmount: {
            amountMicros: '2200000000000',
            currencyCode: 'KRW',
          },
        },
        {
          id: 'first-withdrawal',
          transactionAt: '2026-11-01T22:40:45Z',
          balance: { amountMicros: '24203603000000', currencyCode: 'KRW' },
          incomingAmount: { amountMicros: '0', currencyCode: 'KRW' },
          outgoingAmount: { amountMicros: '30000000000', currencyCode: 'KRW' },
        },
      ],
      pageInfo: { hasNextPage: false },
      hasNextPage: true,
      loading: false,
      refetch,
    });

    expect(
      renderHook(() => useCashFlowDetails('backup-a')).result.current.banks[1],
    ).toEqual({
      name: '국민',
      amount: 22_003_603,
      date: '2026-11-01T22:40:45Z',
    });
  });
  it('does not display a balance when the latest timestamp group is incomplete', () => {
    (useFindManyRecords as jest.Mock).mockReturnValue({
      records: [
        {
          id: 'latest',
          transactionAt: '2026-11-01T22:40:45Z',
          balance: { amountMicros: '100000000', currencyCode: 'KRW' },
        },
      ],
      pageInfo: { hasNextPage: true },
      hasNextPage: false,
      loading: false,
      refetch,
    });

    expect(
      renderHook(() => useCashFlowDetails('backup-a')).result.current.banks[1]
        .amount,
    ).toBeNull();
  });
  it('rejects invalid currency rather than showing a partial sum', () => {
    invalidCount = 1;
    expect(
      renderHook(() => useCashFlowDetails('backup-a')).result.current
        .incomingAmount,
    ).toBeNull();
  });
  it('refreshes all three banks and both incoming checks', async () => {
    await renderHook(() =>
      useCashFlowDetails('backup-a'),
    ).result.current.refetch();
    expect(refetch).toHaveBeenCalledTimes(5);
  });
});
