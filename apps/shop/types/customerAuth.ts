import type { CustomerAuthResponseDto } from '@shared-types'
import type { CustomerSessionRenewalResponse } from '~/types/customerSessionRenewal'

export type CustomerSessionResponseDto = Omit<CustomerAuthResponseDto, 'access_token' | 'token_type'> & CustomerSessionRenewalResponse
