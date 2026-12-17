FROM node:26-alpine AS build

WORKDIR /repo
RUN npm install --global pnpm@10.34.10

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared-types/package.json ./packages/shared-types/
COPY packages/shared-utils/package.json ./packages/shared-utils/
COPY apps/blog/package.json ./apps/blog/
RUN pnpm install --frozen-lockfile

ARG NUXT_PUBLIC_BLOG_SITE_URL=https://soulcuts.com.ua/blog
ARG NUXT_PUBLIC_API_BASE=https://api.soulcuts.com.ua/api/v1

ENV NUXT_PUBLIC_BLOG_SITE_URL=${NUXT_PUBLIC_BLOG_SITE_URL}
ENV NUXT_PUBLIC_API_BASE=${NUXT_PUBLIC_API_BASE}

COPY i18n.config.ts tsconfig.base.json ./
COPY packages ./packages
COPY apps/barbershop/assets ./apps/barbershop/assets
COPY apps/blog ./apps/blog

RUN pnpm --filter @apps/blog build

FROM oven/bun:alpine@sha256:da816670775f4c2b4e990b6b1847cf5540dcdc721a42033dd331ce7a88ba6a3b AS runtime

ENV NITRO_RUNTIME=bun

ENV NODE_ENV=production
ENV NITRO_HOST=0.0.0.0
ENV NITRO_PORT=3000
ENV NUXT_PUBLIC_BLOG_SITE_URL=https://soulcuts.com.ua/blog
ENV NUXT_PUBLIC_API_BASE=https://api.soulcuts.com.ua/api/v1

WORKDIR /app
COPY --from=build /repo/apps/blog/.output ./.output

EXPOSE 3000
CMD ["bun", ".output/server/index.mjs"]
