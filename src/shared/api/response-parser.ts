/**
 * Утилиты парсера ответов для обработки API-ответов от Wildberries.
 *
 * Обеспечивает разбор объектов fetch Response с учётом content-type,
 * поддерживая JSON, text, blob, arrayBuffer, formData и потоковую передачу.
 */

/** Поддерживаемые форматы тела ответа, которые можно запросить явно. */
export type ResponseType =
  | "arrayBuffer"
  | "blob"
  | "json"
  | "formData"
  | "stream"
  | "text";

/**
 * Разобрать тело Response в явно запрошенном формате.
 *
 * @param response - Fetch Response, из которого производится чтение.
 * @param type     - Желаемый формат тела.
 * @returns Разобранное тело в запрошенном формате.
 */
async function parseResponseAs(
  response: Response,
  type: ResponseType,
): Promise<unknown> {
  switch (type) {
    case "arrayBuffer":
      return response.arrayBuffer();
    case "blob":
      return response.blob();
    case "json":
      return response.json();
    case "formData":
      return response.formData();
    case "stream":
      return response.body;
    default:
      return response.text();
  }
}

/**
 * Автоматически определить формат тела из заголовка `Content-Type` ответа
 * и разобрать соответствующим образом.
 *
 * - `text/*`                        -> разбирается как текст
 * - `application/json`              -> разбирается как JSON
 * - `application/problem+json`      -> разбирается как JSON (ответы с ошибками по RFC 7807)
 * - всё остальное / отсутствие заголовка -> разбирается как текст (безопасный запасной вариант)
 *
 * @param response - Fetch Response, из которого производится чтение.
 * @returns Разобранное тело.
 */
async function parseResponseByContentType(
  response: Response,
): Promise<unknown> {
  const contentType = response.headers.get("content-type");

  if (contentType) {
    if (contentType.startsWith("text/")) {
      return response.text();
    }

    if (
      contentType.startsWith("application/json") ||
      contentType.startsWith("application/problem+json")
    ) {
      return response.json();
    }
  }

  return response.text();
}

/**
 * Разобрать тело fetch Response.
 *
 * Если передан явный `responseType`, тело разбирается в этом формате. При сбое
 * разбора в запрошенном формате функция откатывается к автоматическому определению
 * по content-type.
 *
 * Если `responseType` не задан, заголовок content-type анализируется для
 * автоматического выбора наиболее подходящего парсера.
 *
 * Исходный Response никогда не потребляется — для каждой попытки чтения
 * используется `.clone()`, чтобы вызывающая сторона могла обратиться к Response после.
 *
 * @param response     - Fetch Response для разбора.
 * @param responseType - Необязательный явный формат разбора тела.
 * @returns Разобранное тело ответа.
 */
export async function parseResponse(
  response: Response,
  responseType?: ResponseType,
): Promise<unknown> {
  if (!responseType) {
    return await parseResponseByContentType(response.clone());
  }

  try {
    return await parseResponseAs(response.clone(), responseType);
  } catch {
    return await parseResponseByContentType(response.clone());
  }
}
