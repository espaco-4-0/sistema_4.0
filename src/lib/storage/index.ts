import { s3Storage } from "./providers/s3";
import { supabaseStorage } from "./providers/supabase";
import { StorageProvider } from "./types";

// "s3" = MinIO local (diretriz da DTI). "supabase" fica só como fallback durante a migração.
export function storageProviderName(): "s3" | "supabase" {
    return process.env.STORAGE_PROVIDER === "s3" ? "s3" : "supabase";
}

export const storage: StorageProvider = {
    uploadPublic: (...args) => active().uploadPublic(...args),
    uploadPrivate: (...args) => active().uploadPrivate(...args),
    getPrivateUrl: (...args) => active().getPrivateUrl(...args),
    delete: (...args) => active().delete(...args),
    changeVisibility: (...args) => active().changeVisibility(...args),
};

function active(): StorageProvider {
    return storageProviderName() === "s3" ? s3Storage : supabaseStorage;
}
