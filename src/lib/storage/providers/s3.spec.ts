import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();

vi.mock("@aws-sdk/client-s3", () => {
    const command = (name: string) =>
        class {
            constructor(public input: Record<string, unknown>) {
                Object.assign(this, { name });
            }
        };
    return {
        S3Client: class {
            send = send;
        },
        PutObjectCommand: command("Put"),
        GetObjectCommand: command("Get"),
        DeleteObjectCommand: command("Delete"),
        HeadObjectCommand: command("Head"),
        CopyObjectCommand: command("Copy"),
    };
});

vi.mock("@aws-sdk/s3-request-presigner", () => ({
    getSignedUrl: vi.fn().mockResolvedValue("https://arquivos.lab/private-uploads/x?sig=1"),
}));

process.env.S3_ENDPOINT = "http://minio:9000";
process.env.S3_PUBLIC_URL = "https://arquivos.lab/public-uploads";
process.env.S3_ACCESS_KEY = "k";
process.env.S3_SECRET_KEY = "s";

const { s3Storage } = await import("./s3");
const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");

describe("s3Storage", () => {
    beforeEach(() => {
        send.mockReset();
        send.mockResolvedValue({});
    });

    it("uploadPublic grava no bucket público e devolve a URL pública", async () => {
        const result = await s3Storage.uploadPublic(Buffer.from("x"), "posts/Minha Foto.PNG", "image/png");

        expect(result.path).toMatch(/^posts\/[0-9a-f-]{36}-minha-foto\.png$/);
        expect(result.url).toBe(`https://arquivos.lab/public-uploads/${result.path}`);
        expect(send.mock.calls[0][0].input).toMatchObject({ Bucket: "public-uploads", ContentType: "image/png" });
    });

    it("uploadPrivate grava no bucket privado e não devolve URL", async () => {
        const result = await s3Storage.uploadPrivate(Buffer.from("x"), "projects/1/doc.pdf", "application/pdf");

        expect(result.url).toBeUndefined();
        expect(send.mock.calls[0][0].input.Bucket).toBe("private-uploads");
    });

    it("getPrivateUrl extrai a chave de uma URL antiga e assina com a validade pedida", async () => {
        const url = await s3Storage.getPrivateUrl(
            "https://x.supabase.co/storage/v1/object/private-uploads/a/b.pdf",
            300
        );

        expect(url).toContain("sig=1");
        const [, command, options] = vi.mocked(getSignedUrl).mock.calls[0] as unknown as [
            unknown,
            { input: { Bucket: string; Key: string } },
            { expiresIn: number },
        ];
        expect(command.input).toEqual({ Bucket: "private-uploads", Key: "a/b.pdf" });
        expect(options.expiresIn).toBe(300);
    });

    it("changeVisibility copia para o outro bucket e apaga a origem", async () => {
        const result = await s3Storage.changeVisibility("posts/a.png", true);

        const names = send.mock.calls.map(([c]) => c.name);
        expect(names).toEqual(["Head", "Copy", "Delete"]);
        expect(result).toEqual({ path: "posts/a.png", url: "https://arquivos.lab/public-uploads/posts/a.png" });
    });

    it("changeVisibility é idempotente quando o arquivo já está no destino", async () => {
        send.mockRejectedValueOnce(new Error("NotFound")); // não existe na origem
        send.mockResolvedValueOnce({}); // existe no destino

        const result = await s3Storage.changeVisibility("posts/a.png", true);

        expect(send.mock.calls.map(([c]) => c.name)).toEqual(["Head", "Head"]);
        expect(result.path).toBe("posts/a.png");
    });

    it("delete usa o bucket conforme a visibilidade", async () => {
        await s3Storage.delete("a.png", true);
        expect(send.mock.calls[0][0].input).toEqual({ Bucket: "private-uploads", Key: "a.png" });
    });
});
