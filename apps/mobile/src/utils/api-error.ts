import axios from 'axios';

export function getApiError(error: unknown): {
  message: string;
  status?: number;
  code?: string;
} {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string; error?: string } | undefined;
    return {
      message: data?.message ?? error.message ?? 'Bir hata oluştu',
      status: error.response?.status,
      code: data?.error,
    };
  }
  if (error instanceof Error) {
    return { message: error.message };
  }
  return { message: 'Bir hata oluştu' };
}
