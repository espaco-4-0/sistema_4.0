import { randomUUID } from "node:crypto";
import {
    CopyObjectCommand,
    DeleteObjectCommand,
    GetObjectCommand,
    HeadObjectCommand,
    PutObjectCommand,
    S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { StorageProvider, UploadResult } from "../types";

type S3Config = {
    endpoint: string;
    publicEndpoint: string;
    publicUrl: string;
    region: string;
    accessKeyId: string;
    secretAccessKey: string;
    publicBucket: string;
    privateBucket: string;
};

let cachedConfig: S3Config | null = null;
let cachedClient: S3Client | null = null;
let cachedSigner: S3Client | null = null;

// Inicialização preguiçosa: o build do Next avalia os módulos das rotas sem as credenciais.
function config(): S3Config {
    if (cachedConfig) return cachedConfig;

    const endpoint = process.env.S3_ENDPOINT;
    const accessKeyId = process.env.S3_ACCESS_KEY;
    const secretAccessKey = process.env.S3_SECRET_KEY;

    if (!endpoint || !accessKeyId || !secretAccessKey) {
        throw new Error("S3_ENDPOINT, S3_ACCESS_KEY e S3_SECRET_KEY precisam estar definidos.");
    }

    const publicEndpoint = process.env.S3_PUBLIC_ENDPOINT ?? endpoint;

    cachedConfig = {
        endpoint,
        publicEndpoint,
        publicUrl: (
            process.env.S3_PUBLIC_URL ?? `${publicEndpoint}/${process.env.S3_PUBLIC_BUCKET ?? "public-uploads"}`
        ).replace(/\/+$/, ""),
        region: process.env.S3_REGION ?? "us-east-1",
        accessKeyId,
        secretAccessKey,
        publicBucket: process.env.S3_PUBLIC_BUCKET ?? "public-uploads",
        privateBucket: process.env.S3_PRIVATE_BUCKET ?? "private-uploads",
    };
    return cachedConfig;
}

function buildClient(endpoint: string): S3Client {
    const cfg = config();
    return new S3Client({
        endpoint,
        region: cfg.region,
        forcePathStyle: true, // MinIO usa path-style (host/bucket/chave)
        credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
    });
}

// Tráfego servidor→MinIO usa o endpoint interno da rede Docker.
function client(): S3Client {
    return (cachedClient ??= buildClient(config().endpoint));
}

// URLs assinadas precisam apontar para o host que o navegador alcança. A assinatura é local.
function signer(): S3Client {
    return (cachedSigner ??= buildClient(config().publicEndpoint));
}

function sanitizeFileName(name: string) {
    return name
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/[^a-z0-9.\-_]/g, "")
        .replace(/--+/g, "-");
}

function toKey(rawPath: string, bucket: string): string {
    if (!rawPath.startsWith("http")) return rawPath;
    const marker = `${bucket}/`;
    const idx = rawPath.indexOf(marker);
    return idx === -1 ? rawPath : decodeURIComponent(rawPath.slice(idx + marker.length).split("?")[0]);
}

function publicUrlFor(key: string) {
    return `${config().publicUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

async function upload(file: File | Buffer, filePath: string, bucket: string, mimeType?: string): Promise<UploadResult> {
    const buffer = file instanceof File ? Buffer.from(await file.arrayBuffer()) : file;

    const parts = filePath.split("/");
    const fileName = parts.pop()!;
    const folder = parts.join("/");

    const sanitized = sanitizeFileName(fileName);
    const key = folder ? `${folder}/${randomUUID()}-${sanitized}` : `${randomUUID()}-${sanitized}`;

    await client().send(
        new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            Body: buffer,
            ContentType: mimeType ?? "application/octet-stream",
        })
    );

    return { path: key };
}

async function exists(bucket: string, key: string) {
    try {
        await client().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return true;
    } catch {
        return false;
    }
}

export const s3Storage: StorageProvider = {
    async uploadPublic(file, fileName, mimeType) {
        const result = await upload(file, fileName, config().publicBucket, mimeType);
        return { path: result.path, url: publicUrlFor(result.path) };
    },
    async uploadPrivate(file, fileName, mimeType) {
        return await upload(file, fileName, config().privateBucket, mimeType);
    },
    async getPrivateUrl(rawPath, expiresInSeconds = 3600) {
        const { privateBucket } = config();
        const key = toKey(rawPath, privateBucket);
        return await getSignedUrl(signer(), new GetObjectCommand({ Bucket: privateBucket, Key: key }), {
            expiresIn: expiresInSeconds,
        });
    },
    async delete(rawPath, isPrivate = false) {
        const { publicBucket, privateBucket } = config();
        const bucket = isPrivate ? privateBucket : publicBucket;
        await client().send(new DeleteObjectCommand({ Bucket: bucket, Key: toKey(rawPath, bucket) }));
    },
    async changeVisibility(rawPath, toPublic) {
        const { publicBucket, privateBucket } = config();
        const fromBucket = toPublic ? privateBucket : publicBucket;
        const toBucket = toPublic ? publicBucket : privateBucket;

        // Se a URL já aponta para o bucket de destino, não há o que mover.
        const alreadyThere = rawPath.startsWith("http") && rawPath.includes(`${toBucket}/`);
        const key = toKey(rawPath, alreadyThere ? toBucket : fromBucket);

        if (!alreadyThere && !(await exists(fromBucket, key))) {
            if (!(await exists(toBucket, key))) {
                throw new Error(`Arquivo não encontrado (bucket: ${fromBucket}, path: ${key})`);
            }
        } else if (!alreadyThere) {
            await client().send(
                new CopyObjectCommand({
                    Bucket: toBucket,
                    Key: key,
                    CopySource: `${fromBucket}/${key.split("/").map(encodeURIComponent).join("/")}`,
                })
            );
            await client().send(new DeleteObjectCommand({ Bucket: fromBucket, Key: key }));
        }

        return toPublic ? { path: key, url: publicUrlFor(key) } : { path: key };
    },
};
