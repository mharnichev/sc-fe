FROM node:26-alpine AS build

WORKDIR /repo

RUN npm install --global pnpm@9.12.3

COPY i18n.config.ts package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json golar.config.ts ./
COPY packages ./packages
COPY apps/shop ./apps/shop

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @apps/shop lint
RUN pnpm --filter @apps/shop build

FROM node:26-alpine AS runtime

ENV NODE_ENV=production
ENV NITRO_HOST=0.0.0.0
ENV NITRO_PORT=3000

WORKDIR /app
COPY --from=build /repo/apps/shop/.output ./.output

EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
