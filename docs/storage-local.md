# Armazenamento de arquivos local (MinIO)

Diretriz da DTI: não manter dados de alunos em nuvem externa. Os arquivos passam a ficar em um MinIO
no servidor do laboratório, em volume Docker persistente (`minio_data`).

## Como funciona

- `src/lib/storage` expõe a interface `StorageProvider`. O provider é escolhido por `STORAGE_PROVIDER`:
  `s3` (MinIO, recomendado) ou `supabase` (legado, padrão enquanto a migração não termina).
- Buckets: `public-uploads` (leitura anônima, imagens do site) e `private-uploads` (acesso só por URL assinada).
- Documentos de visita ficam no bucket privado em `visitas/<id>/...` (`src/lib/storage/visit-documents.ts`).
- O servidor fala com o MinIO por `S3_ENDPOINT` (rede Docker). As URLs assinadas usam `S3_PUBLIC_ENDPOINT`,
  que o navegador precisa alcançar (proxy reverso da DTI com HTTPS).
- `S3_PUBLIC_URL` (ex.: `https://arquivos.lab.exemplo/public-uploads`) alimenta as URLs públicas, o CSP e o
  `images.remotePatterns` do `next.config.ts`.

## Subir

1. Preencha no `.env`: `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_PUBLIC_ENDPOINT`, `S3_PUBLIC_URL`.
2. `docker compose up -d minio minio-init` (cria os buckets e as políticas).
3. O MinIO escuta só em `127.0.0.1` (9000 API, 9001 console). Exponha a API pelo proxy reverso; **não** exponha o console.

## Migrar os arquivos do Supabase

Simulação (não grava nada) e depois aplicação:

    ./node_modules/.bin/tsx scripts/migrate-storage-to-s3.ts
    ./node_modules/.bin/tsx scripts/migrate-storage-to-s3.ts --apply

Copia os 3 buckets (`public-uploads`, `private-uploads`, `visit-documents`), pula o que já existe e só
reescreve as URLs públicas do banco se todas as cópias deram certo. Nada é apagado no Supabase.
Depois de validar, troque `STORAGE_PROVIDER=s3`. Para voltar atrás, basta voltar para `supabase`.

## Pendente / fora do escopo do código

- Backup e criptografia em repouso do volume `minio_data` (infraestrutura da DTI).
- O PostgreSQL também precisa estar local para cumprir a diretriz por completo.
- URLs do Supabase em `prisma/seeds/blog.ts` são apenas dados de seed.
