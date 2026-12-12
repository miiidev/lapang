/** Cache written by public/sw.js when a brief is shared into the installed PWA. */
const SHARE_CACHE = "lapang-share";
const FILE_KEY = "/__share__/file";
const TEXT_KEY = "/__share__/text";

export interface SharedBrief {
  file: File | null;
  text: string | null;
}

/** Reads and then deletes whatever was shared, so nothing lingers on the device. */
export async function consumeSharedBrief(): Promise<SharedBrief | null> {
  if (typeof caches === "undefined") return null;
  let cache: Cache | null = null;
  try {
    cache = await caches.open(SHARE_CACHE);
    const [fileRes, textRes] = await Promise.all([
      cache.match(FILE_KEY),
      cache.match(TEXT_KEY),
    ]);
    if (!fileRes && !textRes) return null;

    let file: File | null = null;
    if (fileRes) {
      const blob = await fileRes.blob();
      const name = decodeURIComponent(
        fileRes.headers.get("X-File-Name") ?? "shared-brief",
      );
      file = new File([blob], name, { type: blob.type });
    }
    const text = textRes ? (await textRes.text()).trim() || null : null;
    return { file, text };
  } catch (error) {
    console.error("Reading shared brief failed:", error);
    throw new Error(
      "Could not open the shared file. Try uploading it instead.",
    );
  } finally {
    // Never let a shared brief linger on the device, even after a failed read
    if (cache) {
      await Promise.all([cache.delete(FILE_KEY), cache.delete(TEXT_KEY)]).catch(
        () => undefined,
      );
    }
  }
}
