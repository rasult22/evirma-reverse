/**
 * Response parser utilities for handling API responses from Wildberries.
 *
 * Provides content-type aware parsing of fetch Response objects,
 * supporting JSON, text, blob, arrayBuffer, formData, and streaming.
 */

/** Supported response body formats that can be requested explicitly. */
export type ResponseType =
  | "arrayBuffer"
  | "blob"
  | "json"
  | "formData"
  | "stream"
  | "text";

/**
 * Parse a Response body using the explicitly requested format.
 *
 * @param response - The fetch Response to read from.
 * @param type     - The desired body format.
 * @returns The parsed body in the requested format.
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
 * Auto-detect the body format from the response's `Content-Type` header and
 * parse accordingly.
 *
 * - `text/*`                        -> parsed as text
 * - `application/json`              -> parsed as JSON
 * - `application/problem+json`      -> parsed as JSON (RFC 7807 error responses)
 * - anything else / missing header  -> parsed as text (safe fallback)
 *
 * @param response - The fetch Response to read from.
 * @returns The parsed body.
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
 * Parse the body of a fetch Response.
 *
 * When an explicit `responseType` is provided the body is parsed in that
 * format.  If parsing in the requested format fails, the function falls back
 * to automatic content-type detection.
 *
 * When no `responseType` is given, the content-type header is inspected to
 * determine the most appropriate parser automatically.
 *
 * The original Response is never consumed — a `.clone()` is used for every
 * read attempt so the caller can still access the Response afterwards.
 *
 * @param response     - The fetch Response to parse.
 * @param responseType - Optional explicit format to parse the body as.
 * @returns The parsed response body.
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
