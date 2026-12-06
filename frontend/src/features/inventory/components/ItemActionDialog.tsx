import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { Alert } from '../../../components/ui/States'
import { inventoryApi } from '../services/inventoryApi'
import {
  notifyInventoryMutation,
  refreshInventory,
} from '../services/inventoryEvents'
import { inventoryError, statusCode } from '../utils/inventoryErrors'
import { formatDateOnly } from '../utils/dateFormatting'
import type { PharmaceuticalItem } from '../types/inventory'

export function ItemActionDialog({
  item,
  triggerRef,
  onClose,
  onSuccess,
}: {
  item: PharmaceuticalItem
  triggerRef: RefObject<HTMLButtonElement | null>
  onClose: () => void
  onSuccess: () => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const busy = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const action = item.is_archived ? 'Restore' : 'Archive'
  // Writes are submitted once; closing via Escape/backdrop is disabled while the server responds.
  async function confirm() {
    if (busy.current || conflict) return
    busy.current = true
    setPending(true)
    setError('')
    try {
      if (item.is_archived)
        await inventoryApi.restoreItem(item.id, item.record_version)
      else await inventoryApi.archiveItem(item.id, item.record_version)
      notifyInventoryMutation()
      if (mounted.current) onSuccess()
    } catch (failure: unknown) {
      if (mounted.current) {
        setError(inventoryError(failure))
        if ([409, 412, 428].includes(statusCode(failure) ?? 0)) {
          setConflict(true)
          refreshInventory(true)
        }
      }
    } finally {
      busy.current = false
      if (mounted.current) setPending(false)
    }
  }
  return (
    <Dialog
      title={`${action} item`}
      className="confirmation-dialog"
      triggerRef={triggerRef}
      onClose={() => {
        if (!busy.current) onClose()
      }}
    >
      <div className="confirmation-record">
        <strong>{item.brand_name}</strong>
        <p>
          {item.generic_name} · {item.category_name}
        </p>
        <p>Expiry: {formatDateOnly(item.expiry_date)}</p>
      </div>
      <p>
        {item.is_archived
          ? 'Restore this item to active inventory and expiry monitoring? Its expiry status will remain based on its expiry date.'
          : 'Archive this item? It will be removed from active inventory and expiry alerts. You can restore it later from Archived Items.'}
      </p>
      {error && <Alert>{error}</Alert>}
      {conflict && (
        <p>
          Close this dialog and review the refreshed list. Confirm the current
          record again before another mutation.
        </p>
      )}
      <div className="dialog-actions">
        <Button variant="secondary" disabled={pending} onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant={item.is_archived ? 'primary' : 'destructive'}
          loading={pending}
          disabled={conflict}
          onClick={confirm}
        >
          {pending
            ? `${action === 'Archive' ? 'Archiving' : 'Restoring'}…`
            : `${action} item`}
        </Button>
      </div>
    </Dialog>
  )
}
