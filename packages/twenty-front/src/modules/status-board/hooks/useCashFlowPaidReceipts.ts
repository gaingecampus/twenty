import { useEffect, useState } from 'react';
import { useFindManyRecords } from '@/object-record/hooks/useFindManyRecords';
import { type RecordGqlOperationFilter } from 'twenty-shared/types';

// Resolve paid IDs on the server so totals, drilldowns and editable list URLs
// can all use the same ordinary ID exclusion filter.
export const useCashFlowPaidReceipts = (filter: RecordGqlOperationFilter) => {
  const query = useFindManyRecords({
    objectNameSingular: 'expectedReceipt',
    // GraphQL supports relation filters; the shared client type only models scalar leaves.
    filter: {
      and: [filter, { deposit: { depositStatus: { eq: 'PAID' } } }],
    } as unknown as RecordGqlOperationFilter,
    limit: 100,
    orderBy: [{ id: 'AscNullsLast' }],
    recordGqlFields: { id: true },
    fetchPolicy: 'network-only',
  });
  const [fetchingKey, setFetchingKey] = useState<string | undefined>();
  const {
    loading,
    error: queryError,
    queryIdentifier,
    pageInfo,
    fetchMoreRecords,
  } = query;
  const [pagination, setPagination] = useState<{
    key: string;
    error?: Error;
    revision: number;
  }>({ key: '', revision: 0 });
  const paginationError =
    pagination.key === query.queryIdentifier ? pagination.error : undefined;

  useEffect(() => {
    const key = queryIdentifier;
    if (
      loading ||
      queryError ||
      paginationError ||
      pageInfo?.hasNextPage !== true ||
      fetchingKey === key
    )
      return;
    setFetchingKey(key);
    const previousCursor = pageInfo.endCursor;
    void fetchMoreRecords()
      .then((result) => {
        const error = result?.error
          ? new Error(result.error.message)
          : !result?.data || result.data.pageInfo?.endCursor === previousCursor
            ? new Error('Paid receipt pagination did not advance')
            : undefined;
        setPagination((previous) => ({
          key,
          error,
          revision: previous.revision + 1,
        }));
      })
      .catch((error: unknown) => {
        setPagination((previous) => ({
          key,
          error:
            error instanceof Error
              ? error
              : new Error('Paid receipt lookup failed'),
          revision: previous.revision + 1,
        }));
      })
      .finally(() =>
        setFetchingKey((current) => (current === key ? undefined : current)),
      );
  }, [
    loading,
    queryError,
    queryIdentifier,
    pageInfo,
    fetchMoreRecords,
    fetchingKey,
    paginationError,
    pagination.revision,
  ]);

  return {
    ids: query.records.map((record) => record.id),
    loading: query.loading || query.pageInfo?.hasNextPage !== false,
    error: query.error ?? paginationError,
    refetch: async () => {
      setPagination((previous) => ({
        key: '',
        revision: previous.revision + 1,
      }));
      return query.refetch();
    },
  };
};
