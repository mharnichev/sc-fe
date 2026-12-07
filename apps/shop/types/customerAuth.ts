import type { CustomerAuthResponseDto } from '@shared-types'

export type CustomerSessionResponseDto = Omit<CustomerAuthResponseDto, 'access_token' | 'token_type'>
