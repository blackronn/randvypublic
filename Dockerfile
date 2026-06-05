# Randvy API — Cloud Run imajı
# Monorepo notu: workspace kütüphaneleri (shared/database) tsc ile derlenir
# (tsc'den temiz geçerler). API ise tsx ile çalıştırılır — proje baştan beri
# tsx tabanlı (dev script'i tsx) ve API'nin tsc tip-borcu var.
FROM node:20-slim

# Prisma query engine (libssl) + Cloud SQL'e TLS için sertifikalar
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# pnpm'i corepack ile sabit sürümde etkinleştir
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

WORKDIR /app

# Tüm workspace kaynağı kopyalanır (node_modules ve build çıktıları .dockerignore ile hariç).
# Tüm package.json'lar lazım çünkü pnpm workspace grafiğini onlardan kurar.
COPY . .

# SADECE API alt-ağacının bağımlılıkları kurulur (web/mobile/admin'in ağır
# Next/Expo bağımlılıkları kurulmaz). devDependency'ler de gelir (tsx burada).
RUN pnpm install --frozen-lockfile --filter "@appointly/api..."

# Prisma client'ı linux engine ile üret + workspace kütüphanelerini derle
RUN pnpm --filter @appointly/database run db:generate \
  && pnpm --filter @appointly/shared run build \
  && pnpm --filter @appointly/database run build

# Runtime ayarları (install/build'den SONRA — yoksa devDep'ler atlanır)
ENV NODE_ENV=production
ENV PORT=8080
# Kanonik saat dilimi: tüm randevu saatleri İstanbul (UTC+3) wall-clock olarak yorumlanır
ENV TZ=Europe/Istanbul
EXPOSE 8080

# API'yi tsx ile çalıştır (cwd = /app/apps/api)
CMD ["pnpm", "--filter", "@appointly/api", "exec", "tsx", "src/index.ts"]
