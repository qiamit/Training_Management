/** Result of the last action, for the page or the window it was started from. */
export function ActionNotice({
  error,
  message,
}: {
  error: string | null;
  message: string | null;
}) {
  return (
    <>
      {error ? (
        <p role="alert" className="mb-3 text-sm text-red-600">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="mb-3 text-sm text-emerald-700">
          {message}
        </p>
      ) : null}
    </>
  );
}
