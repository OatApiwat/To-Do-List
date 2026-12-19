import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import type { MessageKey } from './messages';
import { alertError, toastSuccess } from './notify';
import { t } from './i18n';

/** Wraps a mutation that refreshes `invalidate` on success and shows a success toast, and reports errors in a dialog. */
export function useSaveMutation<TInput, TResult>(
  fn: (input: TInput) => Promise<TResult>,
  invalidate: QueryKey[],
  onSuccess?: (result: TResult) => void,
  successKey: MessageKey = 'toast.saved',
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (result) => {
      invalidate.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
      onSuccess?.(result);
      toastSuccess(t(successKey));
    },
    onError: (error) => alertError(error),
  });
}
