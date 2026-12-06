import type {
  CreatePharmaceuticalItemRequest,
  PharmaceuticalItem,
  UpdatePharmaceuticalItemRequest,
} from '../types/inventory'
import { isISODate } from './dateFormatting'
export const fieldNames = [
  'category',
  'brand_name',
  'generic_name',
  'manufacturing_date',
  'expiry_date',
  'remaining_expiry_units',
] as const
export type ItemFormValues = Record<(typeof fieldNames)[number], string>
export function initialValues(item?: PharmaceuticalItem): ItemFormValues {
  return Object.fromEntries(
    fieldNames.map((field) => [field, item ? String(item[field]) : '']),
  ) as ItemFormValues
}
export function cleanValues(values: ItemFormValues): ItemFormValues {
  return {
    ...values,
    brand_name: values.brand_name.trim(),
    generic_name: values.generic_name.trim(),
    remaining_expiry_units: values.remaining_expiry_units.trim(),
  }
}
export function validateItem(values: ItemFormValues): Record<string, string> {
  const errors: Record<string, string> = {}
  if (
    !/^\d+$/.test(values.category) ||
    Number(values.category) < 1 ||
    !Number.isSafeInteger(Number(values.category))
  )
    errors.category = 'Select a category.'
  for (const [field, label] of [
    ['brand_name', 'brand name'],
    ['generic_name', 'generic name'],
    ['remaining_expiry_units', 'remaining expiry units'],
  ] as const) {
    if (!values[field].trim()) errors[field] = `Enter ${label}.`
    else if (values[field].trim().length > 255)
      errors[field] = 'Use no more than 255 characters.'
  }
  for (const field of ['manufacturing_date', 'expiry_date'] as const) {
    if (!values[field])
      errors[field] =
        `Enter the ${field === 'expiry_date' ? 'expiry' : 'manufacturing'} date.`
    else if (!isISODate(values[field]))
      errors[field] = 'Enter a valid date in YYYY-MM-DD format.'
  }
  if (
    !errors.manufacturing_date &&
    !errors.expiry_date &&
    values.expiry_date <= values.manufacturing_date
  )
    errors.expiry_date = 'Expiry date must be later than manufacturing date.'
  return errors
}
export function createPayload(
  values: ItemFormValues,
): CreatePharmaceuticalItemRequest {
  const clean = cleanValues(values)
  return { ...clean, category: Number(clean.category) }
}
export function changedPayload(
  values: ItemFormValues,
  initial: ItemFormValues,
): UpdatePharmaceuticalItemRequest {
  const payload = createPayload(values)
  const before = createPayload(initial)
  return Object.fromEntries(
    fieldNames
      .filter((field) => payload[field] !== before[field])
      .map((field) => [field, payload[field]]),
  )
}
