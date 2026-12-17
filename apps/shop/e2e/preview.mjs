import { env } from 'node:process'

export const capturePreviews = !env.CI
