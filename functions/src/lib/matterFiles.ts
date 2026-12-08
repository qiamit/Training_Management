import type { createAdminClient } from "../firebaseAdmin";

type AdminClient = ReturnType<typeof createAdminClient>;

export async function loadMatterSummaries(args: {
  admin: AdminClient;
  programmeId: string;
  matterAssetIds?: unknown;
}): Promise<string[]> {
  let matterQuery = args.admin
    .from("programme_training_assets")
    .select("*")
    .eq("programme_id", args.programmeId)
    .eq("category", "matter_files")
    .order("created_at", { ascending: false });

  if (Array.isArray(args.matterAssetIds) && args.matterAssetIds.length > 0) {
    const cleanIds = args.matterAssetIds
      .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      .slice(0, 30);
    if (cleanIds.length > 0) {
      matterQuery = matterQuery.in("id", cleanIds);
    }
  }

  const { data: matterAssets } = await matterQuery;
  const assets = (Array.isArray(matterAssets) ? matterAssets : []).slice(0, 12);

  return Promise.all(
    assets.map(async (asset: Record<string, any>) => {
      const name = String(asset.file_name || "").toLowerCase();
      const mime = String(asset.mime_type || "").toLowerCase();
      const sourceType = String(asset.source_type || "file");
      if (sourceType === "website" || sourceType === "youtube") {
        return `Source (${sourceType}): ${asset.file_name}\nURL: ${asset.file_url}`;
      }
      const isText =
        sourceType === "text" ||
        mime.startsWith("text/") ||
        name.endsWith(".txt") ||
        name.endsWith(".md") ||
        name.endsWith(".csv");
      let excerpt = "";
      if (
        isText &&
        asset.storage_path &&
        !String(asset.storage_path).startsWith("external/")
      ) {
        try {
          const { data: blob, error: dlError } = await args.admin.storage
            .from("training-assets")
            .download(String(asset.storage_path));
          if (!dlError && blob) {
            const text = await blob.text();
            excerpt = text.slice(0, 4000);
          }
        } catch {
          // ignore download failures; filename still used
        }
      }
      return excerpt
        ? `File: ${asset.file_name}\nContent excerpt:\n${excerpt}`
        : `File: ${asset.file_name} (binary/document — use filename and programme topic as guidance)`;
    }),
  );
}
