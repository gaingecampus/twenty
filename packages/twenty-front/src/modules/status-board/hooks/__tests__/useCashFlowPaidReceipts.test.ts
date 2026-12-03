import { renderHook, waitFor } from '@testing-library/react';
import { useFindManyRecords } from '@/object-record/hooks/useFindManyRecords';
import { useCashFlowPaidReceipts } from '@/status-board/hooks/useCashFlowPaidReceipts';

jest.mock('@/object-record/hooks/useFindManyRecords', () => ({
  useFindManyRecords: jest.fn(),
}));

const filter = { sourceHash: { eq: 'current-backup' } };

it('checks live PAID status through the explicit deposit relation', () => {
  (useFindManyRecords as jest.Mock).mockReturnValue({
    records: [{ id: 'paid-receipt' }],
    queryIdentifier: 'paid-query',
    loading: false,
    pageInfo: { hasNextPage: false },
  });
  const { result } = renderHook(() => useCashFlowPaidReceipts(filter));
  expect(useFindManyRecords).toHaveBeenCalledWith(
    expect.objectContaining({
      objectNameSingular: 'expectedReceipt',
      filter: { and: [filter, { deposit: { depositStatus: { eq: 'PAID' } } }] },
      fetchPolicy: 'network-only',
    }),
  );
  expect(result.current.ids).toEqual(['paid-receipt']);
  expect(result.current.loading).toBe(false);
});

it('loads every page before allowing the aggregate to be published', async () => {
  const page = {
    records: [{ id: 'paid-a' }],
    queryIdentifier: 'paged',
    loading: false,
    pageInfo: { hasNextPage: true, endCursor: 'a' },
    fetchMoreRecords: jest.fn(),
  };
  page.fetchMoreRecords.mockImplementation(async () => {
    page.records.push({ id: 'paid-b' });
    page.pageInfo = { hasNextPage: false, endCursor: 'b' };
    return { data: { pageInfo: page.pageInfo } };
  });
  (useFindManyRecords as jest.Mock).mockImplementation(() => page);
  const { result } = renderHook(() => useCashFlowPaidReceipts(filter));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.ids).toEqual(['paid-a', 'paid-b']);
  expect(page.fetchMoreRecords).toHaveBeenCalledTimes(1);
});

it('does not accept an incomplete page when fetching the rest fails', async () => {
  (useFindManyRecords as jest.Mock).mockReturnValue({
    records: [{ id: 'paid-a' }],
    queryIdentifier: 'failed-page',
    loading: false,
    pageInfo: { hasNextPage: true, endCursor: 'a' },
    fetchMoreRecords: jest
      .fn()
      .mockResolvedValue({ error: new Error('Denied') }),
  });
  const { result } = renderHook(() => useCashFlowPaidReceipts(filter));
  await waitFor(() => expect(result.current.error?.message).toBe('Denied'));
  expect(result.current.loading).toBe(true);
});
