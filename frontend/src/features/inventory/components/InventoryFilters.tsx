import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { Input, Select } from '../../../components/ui/Fields'
import type { Category, PharmaceuticalItemListParams } from '../types/inventory'
import { sortOptions, statuses } from '../utils/listState'

function SearchField({
  search,
  onCommit,
}: {
  search: string
  onCommit: (value: string) => void
}) {
  const [draft, setDraft] = useState(search)
  const [previous, setPrevious] = useState(search)
  // Sync only when the URL changes (including browser Back), never on each keystroke.
  if (previous !== search) {
    setPrevious(search)
    setDraft(search)
  }
  useEffect(() => {
    if (draft.trim() === search) return
    const timer = window.setTimeout(() => onCommit(draft.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [draft, search, onCommit])
  return (
    <div className="inventory-search">
      <Input
        label="Search inventory"
        type="search"
        value={draft}
        placeholder="Brand or generic name"
        onChange={(event) => setDraft(event.target.value)}
      />
      {draft && (
        <Button
          variant="ghost"
          aria-label="Clear search"
          onClick={() => {
            setDraft('')
            onCommit('')
          }}
        >
          Clear search
        </Button>
      )}
    </div>
  )
}
export function InventoryFilters({
  params,
  categories,
  categoriesLoading,
  onChange,
  onClear,
  fixedStatus = false,
}: {
  params: PharmaceuticalItemListParams
  categories: Category[]
  categoriesLoading: boolean
  onChange: (field: string, value: string) => void
  onClear: () => void
  fixedStatus?: boolean
}) {
  const commitRef = useRef(onChange)
  useEffect(() => {
    commitRef.current = onChange
  }, [onChange])
  const onSearch = useCallback(
    (value: string) => commitRef.current('search', value),
    [],
  )
  const hasFilters = Boolean(
    params.search || params.category || params.expiry_status || params.ordering,
  )
  return (
    <section
      className="ui-card inventory-filters"
      aria-label="Inventory filters"
    >
      <SearchField search={params.search ?? ''} onCommit={onSearch} />
      <Select
        label="Category filter"
        value={params.category ?? ''}
        disabled={categoriesLoading}
        onChange={(event) => onChange('category', event.target.value)}
      >
        <option value="">All Categories</option>
        {params.category &&
          !categories.some((c) => c.id === params.category) && (
            <option value={params.category}>
              Category {params.category} (unavailable)
            </option>
          )}
        {categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </Select>
      {!fixedStatus && (
        <Select
          label="Expiry status filter"
          value={params.expiry_status ?? ''}
          onChange={(event) => onChange('expiry_status', event.target.value)}
        >
          <option value="">All Statuses</option>
          {statuses.map((status) => (
            <option key={status.value} value={status.value}>
              {status.label}
            </option>
          ))}
        </Select>
      )}
      <Select
        label="Sort items"
        value={params.ordering?.toString() ?? 'expiry_date'}
        onChange={(event) => onChange('ordering', event.target.value)}
      >
        {sortOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
      {hasFilters && (
        <Button variant="ghost" onClick={onClear}>
          Clear Filters
        </Button>
      )}
    </section>
  )
}
