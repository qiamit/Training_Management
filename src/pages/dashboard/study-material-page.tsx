import { useEffect, useState } from "react";
import { EmptyState, PageHeader, Panel } from "@/components/dashboard-shell";
import { Icon, type IconName } from "@/components/icon";
import { useWorkspaceScopedProfile as useAuth } from "@/features/workspace/WorkspacePreview";
import { triggerBlobDownload } from "@/lib/certificates/html-to-pdf";
import {
  fetchStudyMaterialFile,
  listStudyMaterial,
  studyMaterialView,
  youtubeVideoId,
  type StudyMaterialItem,
  type StudyMaterialProgramme,
  type StudyMaterialView,
} from "@/lib/study-material";

const viewDetails: Record<
  StudyMaterialView,
  { label: string; icon: IconName }
> = {
  pdf: { label: "PDF", icon: "document" },
  image: { label: "Image", icon: "document" },
  html: { label: "Slides", icon: "slides" },
  text: { label: "Text", icon: "text" },
  youtube: { label: "Video", icon: "video" },
  website: { label: "Website", icon: "globe" },
  download: { label: "File", icon: "document" },
};

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const messageOf = (err: unknown) =>
  err instanceof Error ? err.message : "The file could not be opened.";

export function StudyMaterialPage() {
  const { profile } = useAuth();
  const userId = profile?.id;
  const [programmes, setProgrammes] = useState<StudyMaterialProgramme[] | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<StudyMaterialItem | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setProgrammes(null);
    setError(null);
    void listStudyMaterial(userId).then((result) => {
      if (cancelled) return;
      setProgrammes(result.programmes);
      setError(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!userId) return null;

  async function download(item: StudyMaterialItem) {
    setError(null);
    setDownloadingId(item.id);
    try {
      triggerBlobDownload(await fetchStudyMaterialFile(userId!, item), item.name);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="Study Material"
        description="Notes, slides and links your trainer has shared for the trainings you are assigned to."
      />
      {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}
      {programmes === null ? (
        <p className="py-8 text-center text-sm text-ink-2">
          Loading study material…
        </p>
      ) : programmes.length === 0 ? (
        error ? null : (
          <EmptyState message="No study material has been shared for your trainings yet." />
        )
      ) : (
        <div className="space-y-5">
          {programmes.map((programme) => (
            <Panel key={programme.id} className="!p-0 overflow-hidden">
              <h2 className="border-b border-line px-4 py-3 text-base font-semibold text-ink sm:px-5">
                {programme.title}
              </h2>
              <ul className="divide-y divide-line">
                {programme.items.map((item) => {
                  const view = studyMaterialView(item);
                  const { label, icon } = viewDetails[view];
                  const isLink = item.url !== null;
                  return (
                    <li
                      key={item.id}
                      className="flex items-center gap-3 px-4 py-3 sm:px-5"
                    >
                      <Icon name={icon} className="h-5 w-5 shrink-0 text-accent" />
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-medium text-ink">
                          {item.name}
                        </p>
                        <p className="text-xs text-ink-2">
                          {label}
                          {item.size ? ` · ${formatSize(item.size)}` : ""}
                        </p>
                      </div>
                      {view === "website" ? (
                        <a
                          href={item.url ?? undefined}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
                        >
                          Open
                        </a>
                      ) : view !== "download" ? (
                        <button
                          type="button"
                          onClick={() => setViewing(item)}
                          className="shrink-0 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
                        >
                          Open
                        </button>
                      ) : null}
                      {!isLink ? (
                        <button
                          type="button"
                          title="Download"
                          aria-label={`Download ${item.name}`}
                          disabled={downloadingId !== null}
                          onClick={() => void download(item)}
                          className="icon-button"
                        >
                          <Icon
                            name={downloadingId === item.id ? "clock" : "download"}
                          />
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ))}
        </div>
      )}

      {viewing ? (
        <StudyMaterialViewer
          key={viewing.id}
          userId={userId}
          item={viewing}
          onClose={() => setViewing(null)}
        />
      ) : null}
    </div>
  );
}

function StudyMaterialViewer({
  userId,
  item,
  onClose,
}: {
  userId: string;
  item: StudyMaterialItem;
  onClose: () => void;
}) {
  const view = studyMaterialView(item);
  const [file, setFile] = useState<{
    blob: Blob;
    url: string;
    text: string | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (view === "youtube") return;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    void (async () => {
      try {
        const blob = await fetchStudyMaterialFile(
          userId,
          item,
          controller.signal,
        );
        const text =
          view === "html" || view === "text" ? await blob.text() : null;
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setFile({ blob, url: objectUrl, text });
      } catch (err) {
        if (!controller.signal.aborted) setError(messageOf(err));
      }
    })();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [userId, item, view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const frame = "h-full w-full rounded-lg border border-line bg-white";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="study-material-title"
    >
      <div className="flex h-full w-full max-w-6xl flex-col bg-white shadow-xl sm:h-[92vh] sm:rounded-xl">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <h2
            id="study-material-title"
            className="min-w-0 flex-1 truncate text-base font-semibold text-ink"
          >
            {item.name}
          </h2>
          {file && view === "pdf" ? (
            <a
              href={file.url}
              target="_blank"
              rel="noreferrer"
              title="Open in New Tab"
              aria-label="Open in New Tab"
              className="icon-button"
            >
              <Icon name="external" />
            </a>
          ) : null}
          {file ? (
            <button
              type="button"
              title="Download"
              aria-label="Download"
              className="icon-button"
              onClick={() => triggerBlobDownload(file.blob, item.name)}
            >
              <Icon name="download" />
            </button>
          ) : null}
          <button
            type="button"
            title="Close"
            aria-label="Close"
            className="modal-close"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="min-h-0 flex-1 p-2">
          {view === "youtube" ? (
            <iframe
              title={item.name}
              src={`https://www.youtube.com/embed/${youtubeVideoId(item.url)}`}
              allow="encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              className={frame}
            />
          ) : error ? (
            <p className="p-6 text-center text-sm text-red-600">{error}</p>
          ) : !file ? (
            <p className="p-6 text-center text-sm text-ink-2">Opening…</p>
          ) : view === "image" ? (
            <div className="flex h-full items-center justify-center overflow-auto">
              <img
                src={file.url}
                alt={item.name}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : view === "html" ? (
            <iframe
              title={item.name}
              srcDoc={file.text ?? ""}
              sandbox="allow-scripts allow-popups"
              allow="fullscreen"
              className={frame}
            />
          ) : view === "text" ? (
            <pre className="h-full overflow-auto whitespace-pre-wrap break-words rounded-lg bg-fill p-4 font-sans text-sm text-ink">
              {file.text}
            </pre>
          ) : (
            <iframe title={item.name} src={file.url} className={frame} />
          )}
        </div>
      </div>
    </div>
  );
}
