import { storage, storageProviderName } from ".";
import { deleteVisitDocument, getSignedDownloadUrl, uploadVisitDocument } from "../supabase-server";

// Documentos de visita têm bucket próprio no Supabase legado; no MinIO ficam no bucket privado.
export async function saveVisitDocument(visitId: number, file: File): Promise<string> {
    if (storageProviderName() === "supabase") return uploadVisitDocument(visitId, file);

    const result = await storage.uploadPrivate(file, `visitas/${visitId}/${file.name}`, file.type);
    return result.path;
}

export async function getVisitDocumentUrl(storagePath: string): Promise<string> {
    if (storageProviderName() === "supabase") return getSignedDownloadUrl(storagePath);
    return storage.getPrivateUrl(storagePath, 60 * 60);
}

export async function removeVisitDocument(storagePath: string): Promise<void> {
    if (storageProviderName() === "supabase") return deleteVisitDocument(storagePath);
    await storage.delete(storagePath, true);
}
