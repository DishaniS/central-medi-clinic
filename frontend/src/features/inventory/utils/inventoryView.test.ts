import { describe, expect, it } from 'vitest'
import { formatDateOnly, isISODate } from './dateFormatting'
import { inventoryReturnPath, listQuery, readListState } from './listState'
import {
  changedPayload,
  createPayload,
  initialValues,
  validateItem,
} from './itemForm'

describe('date-only presentation', () => {
  it.each([
    ['2027-01-01', '2027/01/01'],
    ['2028-02-29', '2028/02/29'],
    ['0001-01-01', '0001/01/01'],
    ['1900-02-29', '—'],
    ['2026-04-31', '—'],
    ['2026-2-01', '—'],
    ['', '—'],
    [undefined, '—'],
    [null, '—'],
  ])('formats %s without correcting it', (value, expected) =>
    expect(formatDateOnly(value)).toBe(expected),
  )
  it('validates Gregorian boundaries without a browser clock', () => {
    expect(isISODate('2000-02-29')).toBe(true)
    expect(isISODate('0000-01-01')).toBe(false)
    expect(isISODate('2026-13-01')).toBe(false)
  })
})
describe('inventory view settings', () => {
  it('normalizes malformed, unknown and duplicate URL values', () => {
    const query = new URLSearchParams(
      'page=-4&page_size=500&category=NaN&expiry_status=expires_today&ordering=password&unknown=x',
    )
    expect(listQuery(readListState(query)).toString()).toBe('')
  })
  it('round trips allowed combined parameters and trims search', () => {
    const state = readListState(
      new URLSearchParams(
        'search=%20cef%20&category=17&expiry_status=expired&ordering=-brand_name&page=2&page_size=10',
      ),
    )
    expect(state).toEqual({
      search: 'cef',
      category: 17,
      expiry_status: 'expired',
      ordering: '-brand_name',
      page: 2,
      page_size: 10,
    })
    expect(readListState(listQuery(state))).toEqual(state)
  })
  it.each([
    'https://evil.example',
    '//evil.example',
    '/login',
    '/items/new',
    '/items/../login',
    '/items#secret',
  ])('rejects external or unsupported return path %s', (value) =>
    expect(inventoryReturnPath(value)).toBe('/items'),
  )
  it('retains only valid inventory view parameters in return paths', () =>
    expect(inventoryReturnPath('/items?search=cef&page=2&token=secret')).toBe(
      '/items?search=cef&page=2',
    ))
})
describe('six-field validation and write boundary', () => {
  const values = {
    category: '17',
    brand_name: ' Bexitil 500 ',
    generic_name: 'Cefuroxime 500 mg',
    manufacturing_date: '2026-01-15',
    expiry_date: '2027-01-01',
    remaining_expiry_units: '10 boxes or 300 tablets',
  }
  it('requires exactly six values and rejects whitespace', () => {
    expect(Object.keys(validateItem(initialValues()))).toHaveLength(6)
    expect(validateItem({ ...values, brand_name: '  ' })).toHaveProperty(
      'brand_name',
    )
  })
  it.each(['2026-01-15', '2026-01-14', '2026-02-30'])(
    'rejects invalid or non-increasing expiry %s',
    (expiry_date) =>
      expect(validateItem({ ...values, expiry_date })).toHaveProperty(
        'expiry_date',
      ),
  )
  it('accepts expired records, flexible zero units and leaves future-manufacturing checks to the server', () => {
    expect(
      validateItem({
        ...values,
        manufacturing_date: '2000-01-01',
        expiry_date: '2001-01-01',
        remaining_expiry_units: '0 tablets',
      }),
    ).toEqual({})
    expect(
      validateItem({
        ...values,
        manufacturing_date: '9998-01-01',
        expiry_date: '9999-01-01',
      }),
    ).toEqual({})
  })
  it('validates maximum field lengths', () =>
    expect(
      validateItem({ ...values, remaining_expiry_units: 'x'.repeat(256) }),
    ).toHaveProperty('remaining_expiry_units'))
  it('trims only text, converts category and submits only six writable keys', () => {
    expect(createPayload(values)).toEqual({
      ...values,
      category: 17,
      brand_name: 'Bexitil 500',
    })
    expect(Object.keys(createPayload(values))).toHaveLength(6)
  })
  it('produces changed fields only, and an empty object for unchanged input', () => {
    expect(changedPayload(values, values)).toEqual({})
    expect(
      changedPayload(
        { ...values, remaining_expiry_units: '0 tablets' },
        values,
      ),
    ).toEqual({ remaining_expiry_units: '0 tablets' })
  })
})
