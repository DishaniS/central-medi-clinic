import { Button } from '../../../components/ui/Button'
import { Select } from '../../../components/ui/Fields'
import type { PharmaceuticalItemListResponse } from '../types/inventory'
export function InventoryPagination({
  response,
  page,
  size,
  pending,
  onChange,
}: {
  response: PharmaceuticalItemListResponse
  page: number
  size: number
  pending: boolean
  onChange: (field: string, value: string) => void
}) {
  const start = response.count ? (page - 1) * size + 1 : 0
  const end = Math.min(page * size, response.count)
  return (
    <nav className="inventory-pagination" aria-label="Inventory pagination">
      <p aria-live="polite">
        {start}–{end} of {response.count} items · Page {page} of{' '}
        {Math.max(1, Math.ceil(response.count / size))}
      </p>
      <Select
        label="Items per page"
        value={size}
        onChange={(event) => onChange('page_size', event.target.value)}
      >
        {[10, 20, 50].map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </Select>
      <div className="pagination-actions">
        <Button
          variant="secondary"
          disabled={!response.previous || pending}
          onClick={() => onChange('page', String(page - 1))}
        >
          Previous
        </Button>
        <Button
          variant="secondary"
          disabled={!response.next || pending}
          onClick={() => onChange('page', String(page + 1))}
        >
          Next
        </Button>
      </div>
    </nav>
  )
}
