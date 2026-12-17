FROM node:26-alpine AS build

WORKDIR /repo

RUN npm install --global pnpm@10.34.10

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared-types/package.json ./packages/shared-types/
COPY packages/shared-utils/package.json ./packages/shared-utils/
COPY apps/shop/package.json ./apps/shop/
RUN pnpm install --frozen-lockfile

COPY i18n.config.ts tsconfig.base.json golar.config.ts ./
COPY packages ./packages
COPY apps/shop ./apps/shop

RUN pnpm --filter @apps/shop lint
RUN pnpm --filter @apps/shop build

FROM oven/bun:alpine@sha256:da816670775f4c2b4e990b6b1847cf5540dcdc721a42033dd331ce7a88ba6a3b AS runtime

ENV NITRO_RUNTIME=bun

ENV NODE_ENV=production
ENV NITRO_HOST=0.0.0.0
ENV NITRO_PORT=3000

WORKDIR /app
COPY --from=build /repo/apps/shop/.output ./.output

EXPOSE 3000
CMD ["bun", ".output/server/index.mjs"]
