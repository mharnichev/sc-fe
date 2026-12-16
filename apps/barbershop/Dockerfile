FROM node:26-alpine AS build

WORKDIR /repo

RUN npm install --global pnpm@9.12.3

COPY i18n.config.ts package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/barbershop ./apps/barbershop
COPY apps/blog/assets ./apps/blog/assets

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @apps/barbershop build

FROM oven/bun:alpine@sha256:da816670775f4c2b4e990b6b1847cf5540dcdc721a42033dd331ce7a88ba6a3b AS runtime

ENV NITRO_RUNTIME=bun

ENV NODE_ENV=production
ENV NITRO_HOST=0.0.0.0
ENV NITRO_PORT=3000

WORKDIR /app
COPY --from=build /repo/apps/barbershop/.output ./.output

EXPOSE 3000
CMD ["bun", ".output/server/index.mjs"]
