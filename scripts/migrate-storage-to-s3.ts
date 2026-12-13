/**
 * Copia os arquivos dos buckets do Supabase para o MinIO local e reescreve as URLs públicas no banco.
 *
 * Uso (simulação por padrão; nada é gravado):
 *   ./node_modules/.bin/tsx scripts/migrate-storage-to-s3.ts
 *   ./node_modules/.bin/tsx scripts/migrate-storage-to-s3.ts --apply
 *
 * É idempotente: objetos que já existem no destino são pulados e o reescrito de URLs só altera
 * linhas que ainda apontam para o Supabase. Os arquivos NÃO são apagados no Supabase.
 */
import "dotenv/config";

import { HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PrismaPg } from "@prisma/adapter-pg";
import { SupabaseClient, createClient } from "@supabase/supabase-js";

import { PrismaClient } from "../src/generated/prisma/client";

const apply = process.argv.includes("--apply");

function required(name: string): string {
    const value = process.env[name];
    if (!value) throw new Error(`Variável de ambiente ${name} não definida.`);
    return value;
}

const supabaseUrl = required("SUPABASE_URL").replace(/\/+$/, "");
const supabase: SupabaseClient = createClient(supabaseUrl, required("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
});

const s3 = new S3Client({
    endpoint: required("S3_ENDPOINT"),
    region: process.env.S3_REGION ?? "us-east-1",
    forcePathStyle: true,
    credentials: { accessKeyId: required("S3_ACCESS_KEY"), secretAccessKey: required("S3_SECRET_KEY") },
});

const PUBLIC_BUCKET = process.env.S3_PUBLIC_BUCKET ?? "public-uploads";
const PRIVATE_BUCKET = process.env.S3_PRIVATE_BUCKET ?? "private-uploads";

// bucket de origem no Supabase → bucket de destino no MinIO
const BUCKETS: Array<{ from: string; to: string }> = [
    { from: "public-uploads", to: PUBLIC_BUCKET },
    { from: "private-uploads", to: PRIVATE_BUCKET },
    { from: "visit-documents", to: PRIVATE_BUCKET },
];

// Colunas que guardam a URL pública completa (as privadas guardam só a chave).
const URL_COLUMNS: Array<[table: string, column: string]> = [
    ["PostPhoto", "url"],
    ["GalleryItem", "url"],
    ["CertificateTemplate", "fileUrl"],
    ["CertificateSignature", "signatureImageUrl"],
    ["Badge", "iconUrl"],
    ["User", "avatarUrl"],
    ["ProjectPhoto", "url"],
];

async function* listFiles(bucket: string, prefix = ""): AsyncGenerator<string> {
    const pageSize = 100;
    for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase.storage.from(bucket).list(prefix, { limit: pageSize, offset });
        if (error) throw new Error(`Falha ao listar ${bucket}/${prefix}: ${error.message}`);
        if (!data?.length) return;

        for (const entry of data) {
            const path = prefix ? `${prefix}/${entry.name}` : entry.name;
            // Pastas vêm sem `id`.
            if (entry.id === null) yield* listFiles(bucket, path);
            else yield path;
        }
        if (data.length < pageSize) return;
    }
}

async function existsInS3(bucket: string, key: string) {
    try {
        await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return true;
    } catch {
        return false;
    }
}

async function copyBucket(from: string, to: string) {
    let copied = 0;
    let skipped = 0;
    let failed = 0;

    for await (const key of listFiles(from)) {
        if (await existsInS3(to, key)) {
            skipped++;
            continue;
        }
        if (!apply) {
            console.log(`  [simulação] ${from}/${key} → ${to}/${key}`);
            copied++;
            continue;
        }
        try {
            const { data, error } = await supabase.storage.from(from).download(key);
            if (error || !data) throw new Error(error?.message ?? "arquivo vazio");
            await s3.send(
                new PutObjectCommand({
                    Bucket: to,
                    Key: key,
                    Body: Buffer.from(await data.arrayBuffer()),
                    ContentType: data.type || "application/octet-stream",
                })
            );
            copied++;
        } catch (err) {
            failed++;
            console.error(`  FALHA ${from}/${key}:`, err instanceof Error ? err.message : err);
        }
    }

    console.log(`${from} → ${to}: ${copied} copiados, ${skipped} já existiam, ${failed} falhas`);
    return failed;
}

async function rewriteUrls() {
    const newBase = required("S3_PUBLIC_URL").replace(/\/+$/, "");
    const oldBase = `${supabaseUrl}/storage/v1/object/public/public-uploads`;
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: required("DATABASE_URL") }) });

    try {
        for (const [table, column] of URL_COLUMNS) {
            const pattern = `${oldBase}%`;
            const rows = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(
                `SELECT COUNT(*) AS count FROM "${table}" WHERE "${column}" LIKE $1`,
                pattern
            );
            const count = Number(rows[0]?.count ?? 0);
            if (apply && count > 0) {
                await prisma.$executeRawUnsafe(
                    `UPDATE "${table}" SET "${column}" = REPLACE("${column}", $1, $2) WHERE "${column}" LIKE $3`,
                    oldBase,
                    newBase,
                    pattern
                );
            }
            console.log(`${table}.${column}: ${count} URL(s) ${apply ? "reescritas" : "a reescrever"}`);
        }
    } finally {
        await prisma.$disconnect();
    }
}

async function main() {
    console.log(apply ? "MODO APLICAR" : "MODO SIMULAÇÃO (use --apply para gravar)");
    let failures = 0;
    for (const { from, to } of BUCKETS) failures += await copyBucket(from, to);

    // Só reescreve as URLs se todos os arquivos foram copiados, para não deixar link quebrado.
    if (failures > 0) {
        console.error(`\n${failures} arquivo(s) falharam; as URLs do banco NÃO foram alteradas.`);
        process.exit(1);
    }
    await rewriteUrls();
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
