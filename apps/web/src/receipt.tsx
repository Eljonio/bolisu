import { useMutation } from "@tanstack/react-query";
import { client, RequestError, unwrap, useFeatures } from "./api.ts";
import { Failure } from "./ui.tsx";

const MAX_SIDE = 1600;
const QUALITY = 0.82;

export type ReceiptDraft = { title: string; amount: number; currency: string | null };

/** Phone photos weigh megabytes. The text stays readable at this size, and location data is dropped. */
export async function toSmallJpeg(file: File): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new RequestError("bad_photo");
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = new OffscreenCanvas(
    Math.round(image.width * scale),
    Math.round(image.height * scale),
  );
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  // canvas.toBlob waits for an idle page and was seen to take five seconds.
  return canvas.convertToBlob({ type: "image/jpeg", quality: QUALITY });
}

/** Sends a shrunk photo to the server, which asks Gemini and returns a draft. Nothing is saved. */
export async function readReceipt(groupId: string, file: File): Promise<ReceiptDraft> {
  const photo = await toSmallJpeg(file);
  return unwrap<ReceiptDraft>(
    client.POST("/v1/groups/{groupId}/receipts", {
      params: { path: { groupId } },
      body: photo as never,
      bodySerializer: (body) => body as unknown as Blob,
      headers: { "content-type": "image/jpeg" },
    }),
  );
}

export function ReceiptPhoto({
  groupId,
  onDraft,
}: {
  groupId: string;
  onDraft: (draft: ReceiptDraft) => void;
}) {
  const features = useFeatures();
  const read = useMutation({
    mutationFn: (file: File) => readReceipt(groupId, file),
    onSuccess: onDraft,
  });
  if (!features.data?.receipts) return null;
  return (
    <div className="stack receipt">
      <label className="upload">
        <input
          type="file"
          accept="image/*"
          disabled={read.isPending}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) read.mutate(file);
          }}
        />
        {read.isPending ? "Читаем чек" : "Заполнить по фото чека"}
      </label>
      <small>Фото отправится в Google Gemini. Мы его не храним.</small>
      {read.isSuccess && <p role="status">Проверьте сумму и нажмите «Добавить».</p>}
      <Failure error={read.error} />
    </div>
  );
}
