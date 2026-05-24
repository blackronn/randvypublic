import { useQuery, useMutation, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';
import { api, type ApiSuccessResponse } from '@/services/api';

export function useApiQuery<T>(
  key: unknown[],
  url: string,
  options?: Omit<UseQueryOptions<T>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data } = await api.get<ApiSuccessResponse<T>>(url);
      return data.data;
    },
    ...options,
  });
}

export function useApiMutation<TData, TVariables>(
  method: 'post' | 'put' | 'patch' | 'delete',
  url: string | ((vars: TVariables) => string),
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (variables: TVariables) => {
      const resolvedUrl = typeof url === 'function' ? url(variables) : url;
      const { data } = await api[method]<ApiSuccessResponse<TData>>(resolvedUrl, variables);
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries();
    },
  });
}
