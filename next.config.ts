const isDev = process.env.NODE_ENV === "development";

// Host do storage de arquivos (MinIO local). Os domínios do Supabase seguem liberados
// apenas enquanto a migração dos arquivos antigos não termina.
const storagePublicUrl = process.env.S3_PUBLIC_URL ? new URL(process.env.S3_PUBLIC_URL) : null;

const cspHeader = `
    default-src 'self';
    script-src 'self' 'unsafe-inline' ${isDev ? "'unsafe-eval'" : ""};
    style-src 'self' 'unsafe-inline';
    img-src 'self' blob: data: images.unsplash.com rllnjjtrzwizgrndgfep.supabase.co ${storagePublicUrl?.origin ?? ""};
    font-src 'self';
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-ancestors 'none';
    connect-src 'self' blob: ${isDev ? "ws://localhost:3000 ws://0.0.0.0:3000 http://localhost:* http://127.0.0.1:*" : ""};
    upgrade-insecure-requests;
`
    .replace(/\s{2,}/g, " ")
    .trim(); // Limpa espaços extras e quebras de linha

/** @type {import('next').NextConfig} */
const nextConfig = {
    // Evita que o Turbopack tente compilar o @vercel/otel internamente
    serverExternalPackages: ["@vercel/otel"],

    // futuro teste pra ci/cd
    output: "standalone",

    // Dps apagar issae quando pegar as images dos cursos via API
    images: {
        remotePatterns: [
            {
                protocol: "https",
                hostname: "images.unsplash.com",
                pathname: "/**",
            },
            {
                protocol: "https",
                hostname: "rllnjjtrzwizgrndgfep.supabase.co",
                pathname: "/storage/v1/object/public/**",
            },
            ...(storagePublicUrl
                ? [
                      {
                          protocol: storagePublicUrl.protocol.replace(":", "") as "http" | "https",
                          hostname: storagePublicUrl.hostname,
                          ...(storagePublicUrl.port && { port: storagePublicUrl.port }),
                          pathname: "/**",
                      },
                  ]
                : []),
        ],
    },

    async headers() {
        return [
            {
                source: "/:path*",
                headers: [
                    {
                        key: "Content-Security-Policy",
                        value: cspHeader,
                    },
                    {
                        key: "X-Frame-Options",
                        value: "DENY",
                    },
                    {
                        key: "X-Content-Type-Options",
                        value: "nosniff",
                    },
                    {
                        key: "Referrer-Policy",
                        value: "origin-when-cross-origin",
                    },
                    {
                        key: "Strict-Transport-Security",
                        value: "max-age=31536000; includeSubDomains; preload",
                    },
                ],
            },
        ];
    },
};

module.exports = nextConfig;
