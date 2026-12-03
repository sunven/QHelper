import { getErrorMessage } from '@/lib/utils'
import type {
  AjaxInterceptorMessage,
  AjaxInterceptorResponse,
} from '@/types/ajax-interceptor'

export async function sendAjaxInterceptorMessage<T>(
  message: AjaxInterceptorMessage,
): Promise<T> {
  let response: AjaxInterceptorResponse<T> | undefined

  try {
    response = (await chrome.runtime.sendMessage(message)) as
      | AjaxInterceptorResponse<T>
      | undefined
  } catch (error) {
    throw new Error(getErrorMessage(error))
  }

  if (!response) {
    throw new Error('接口拦截服务未响应')
  }

  if (!response.ok) {
    throw new Error(response.error)
  }

  return response.data
}
