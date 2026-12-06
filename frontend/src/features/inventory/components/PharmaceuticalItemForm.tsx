import { useEffect, useRef, useState } from 'react'
import { useBlocker, useLocation, useNavigate } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Input, Select } from '../../../components/ui/Fields'
import { Dialog } from '../../../components/ui/Dialog'
import { Alert } from '../../../components/ui/States'
import { useAuth } from '../../auth/hooks/useAuth'
import { inventoryApi } from '../services/inventoryApi'
import { notifyInventoryMutation } from '../services/inventoryEvents'
import type { Category, PharmaceuticalItem } from '../types/inventory'
import {
  changedPayload,
  cleanValues,
  createPayload,
  fieldNames,
  initialValues,
  validateItem,
} from '../utils/itemForm'
import {
  inventoryError,
  inventoryFieldErrors,
  statusCode,
} from '../utils/inventoryErrors'
import { inventoryReturnPath } from '../utils/listState'
import { formatDateOnly } from '../utils/dateFormatting'
import { ExpiryStatusBadge } from './ExpiryStatusBadge'

export function PharmaceuticalItemForm({
  item,
  categories,
}: {
  item?: PharmaceuticalItem
  categories: Category[]
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const { state: auth } = useAuth()
  const [initial, setInitial] = useState(() => initialValues(item))
  const [reviewedItem, setReviewedItem] = useState(item)
  const [latest, setLatest] = useState<PharmaceuticalItem | null>(null)
  const [conflict, setConflict] = useState(false)
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const saved = useRef(false)
  const mounted = useRef(true)
  const form = useRef<HTMLFormElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const summary = useRef<HTMLDivElement>(null)
  const returnTo = inventoryReturnPath(location.state?.returnTo)
  const dirty = fieldNames.some(
    (field) => cleanValues(values)[field] !== cleanValues(initial)[field],
  )
  const blocker = useBlocker(
    ({ nextLocation }) =>
      dirty &&
      !saved.current &&
      auth.status === 'authenticated' &&
      nextLocation.pathname !== '/login',
  )
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    if (!dirty || auth.status !== 'authenticated') return
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!saved.current) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [dirty, auth.status])
  function focusError(fields: Record<string, string>) {
    const first = fieldNames.find((field) => fields[field])
    if (first)
      form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
    else summary.current?.focus()
  }
  useEffect(() => {
    // Backend failures arrive while the fieldset is disabled. Focus after React
    // commits the enabled controls and their accessible error descriptions.
    if (!pending && Object.keys(errors).length) {
      const first = fieldNames.find((field) => errors[field])
      if (first)
        form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
      else summary.current?.focus()
    }
  }, [errors, pending])
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy.current || conflict) return
    const validation = validateItem(values)
    setErrors(validation)
    setError('')
    if (Object.keys(validation).length) {
      focusError(validation)
      return
    }
    const changes = changedPayload(values, initial)
    if (item && !Object.keys(changes).length) return
    busy.current = true
    setPending(true)
    try {
      if (item)
        await inventoryApi.updateItem(
          item.id,
          changes,
          reviewedItem!.record_version,
        )
      else await inventoryApi.createItem(createPayload(values))
      notifyInventoryMutation()
      if (mounted.current) {
        saved.current = true
        navigate(returnTo, { state: { notice: item ? 'updated' : 'created' } })
      }
    } catch (failure: unknown) {
      if (mounted.current) {
        if ([409, 412, 428].includes(statusCode(failure) ?? 0))
          setConflict(true)
        const fields = inventoryFieldErrors(failure)
        setErrors(fields)
        setError(fields.non_field_errors ?? inventoryError(failure))
        focusError(fields)
      }
    } finally {
      busy.current = false
      if (mounted.current) setPending(false)
    }
  }
  async function reviewLatest() {
    if (!item || busy.current) return
    busy.current = true
    setPending(true)
    try {
      const current = await inventoryApi.getItem(item.id)
      if (mounted.current) {
        if (current.is_archived)
          setError(
            'This item is archived. Your input remains available; return to inventory to review it.',
          )
        else setLatest(current)
      }
    } catch (failure: unknown) {
      if (mounted.current) setError(inventoryError(failure))
    } finally {
      busy.current = false
      if (mounted.current) setPending(false)
    }
  }
  function acceptReview() {
    if (!latest) return
    const next = initialValues(latest)
    const merged = { ...next }
    for (const field of fieldNames) {
      if (cleanValues(values)[field] !== cleanValues(initial)[field])
        merged[field] = values[field]
    }
    setInitial(next)
    setValues(merged)
    setReviewedItem(latest)
    setLatest(null)
    setConflict(false)
    setError('')
  }
  const inactive =
    reviewedItem &&
    !categories.some((category) => category.id === reviewedItem.category)
  return (
    <>
      {item && (
        <Card className="editor-status">
          <p>Expiry status at last explicit review</p>
          <ExpiryStatusBadge
            expiry_status={reviewedItem!.expiry_status}
            remaining_days={reviewedItem!.remaining_days}
          />
        </Card>
      )}
      {conflict && (
        <Card>
          <section aria-label="Concurrent edit review">
            <h2>Review changes before saving</h2>
            <p>
              Your unsaved input is retained below. Retrieving the latest record
              does not submit or replace your changes.
            </p>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={reviewLatest}
            >
              Retrieve latest record
            </Button>
            {latest && (
              <>
                <h3>Latest server record</h3>
                <dl className="conflict-record">
                  <dt>Category</dt>
                  <dd>{latest.category_name}</dd>
                  <dt>Brand Name</dt>
                  <dd>{latest.brand_name}</dd>
                  <dt>Generic Name</dt>
                  <dd>{latest.generic_name}</dd>
                  <dt>Manufacturing Date</dt>
                  <dd>{formatDateOnly(latest.manufacturing_date)}</dd>
                  <dt>Expiry Date</dt>
                  <dd>{formatDateOnly(latest.expiry_date)}</dd>
                  <dt>Remaining Expiry Units</dt>
                  <dd>{latest.remaining_expiry_units}</dd>
                </dl>
                <p>
                  Keep fields you changed; use the reviewed server values for
                  other fields. Then review the form and save deliberately.
                </p>
                <Button
                  variant="secondary"
                  disabled={pending}
                  onClick={acceptReview}
                >
                  Keep my changes and use reviewed record
                </Button>
              </>
            )}
          </section>
        </Card>
      )}
      <Card>
        <form
          ref={form}
          className="item-form"
          noValidate
          onSubmit={submit}
          aria-label={
            item ? 'Edit pharmaceutical item' : 'Add pharmaceutical item'
          }
        >
          <div ref={summary} className="form-summary" tabIndex={-1}>
            {error && <Alert>{error}</Alert>}
          </div>
          <fieldset disabled={pending}>
            <legend className="sr-only">Pharmaceutical details</legend>
            <div className="item-form-grid">
              <Select
                name="category"
                id="item-category"
                label="Category"
                required
                value={values.category}
                error={errors.category}
                onChange={(event) =>
                  setValues({ ...values, category: event.target.value })
                }
              >
                <option value="">Select a category</option>
                {inactive && (
                  <option value={reviewedItem!.category}>
                    {reviewedItem!.category_name} (inactive — current
                    assignment)
                  </option>
                )}
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
              <Input
                name="brand_name"
                id="item-brand"
                label="Brand Name"
                required
                maxLength={255}
                placeholder="Enter brand name"
                value={values.brand_name}
                error={errors.brand_name}
                onChange={(event) =>
                  setValues({ ...values, brand_name: event.target.value })
                }
              />
              <Input
                name="generic_name"
                id="item-generic"
                label="Generic Name"
                required
                maxLength={255}
                placeholder="Enter generic name"
                value={values.generic_name}
                error={errors.generic_name}
                onChange={(event) =>
                  setValues({ ...values, generic_name: event.target.value })
                }
              />
              <Input
                name="manufacturing_date"
                id="item-manufacturing"
                type="date"
                label="Manufacturing Date"
                required
                value={values.manufacturing_date}
                error={errors.manufacturing_date}
                onChange={(event) =>
                  setValues({
                    ...values,
                    manufacturing_date: event.target.value,
                  })
                }
              />
              <Input
                name="expiry_date"
                id="item-expiry"
                type="date"
                label="Expiry Date"
                required
                value={values.expiry_date}
                error={errors.expiry_date}
                onChange={(event) =>
                  setValues({ ...values, expiry_date: event.target.value })
                }
              />
              <div className="full-width">
                <Input
                  name="remaining_expiry_units"
                  id="item-units"
                  label="Remaining Expiry Units"
                  required
                  maxLength={255}
                  placeholder="e.g. 10 boxes or 300 tablets"
                  hint="Free text, as written on your stock record. Up to 255 characters."
                  value={values.remaining_expiry_units}
                  error={errors.remaining_expiry_units}
                  onChange={(event) =>
                    setValues({
                      ...values,
                      remaining_expiry_units: event.target.value,
                    })
                  }
                />
              </div>
            </div>
          </fieldset>
          {item && !dirty && <p className="form-note">No changes to save.</p>}
          <div className="form-actions">
            <Button
              type="submit"
              loading={pending}
              disabled={conflict || Boolean(item && !dirty)}
            >
              {pending ? 'Saving…' : item ? 'Save Changes' : 'Save Item'}
            </Button>
            <Button
              ref={cancel}
              variant="secondary"
              disabled={pending}
              onClick={() => navigate(returnTo)}
            >
              Cancel
            </Button>
          </div>
        </form>
      </Card>
      {blocker.state === 'blocked' && (
        <Dialog
          title="Discard unsaved changes?"
          className="confirmation-dialog"
          triggerRef={cancel}
          onClose={() => blocker.reset()}
        >
          <p>
            {pending
              ? 'A save is in progress. Please wait for its result before leaving.'
              : 'Your changes have not been saved. Stay here to continue editing, or discard them and leave.'}
          </p>
          <div className="dialog-actions">
            <Button variant="secondary" onClick={() => blocker.reset()}>
              Keep editing
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => blocker.proceed()}
            >
              Discard changes
            </Button>
          </div>
        </Dialog>
      )}
    </>
  )
}
