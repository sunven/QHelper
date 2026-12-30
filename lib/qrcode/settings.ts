import { defineSetting } from '@/lib/settings'
import { DEFAULT_QR_APPEARANCE, normalizeQrAppearance } from './core'

export const qrAppearanceSetting = defineSetting(
  'qrcode-appearance-v1',
  DEFAULT_QR_APPEARANCE,
  normalizeQrAppearance,
  { area: 'local' },
)
