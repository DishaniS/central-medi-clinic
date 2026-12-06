import { useCallback } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../../components/ui/Page'
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../../components/ui/States'
import { useCategories } from '../hooks/useCategories'
import { useResource } from '../hooks/useResource'
import { inventoryApi } from '../services/inventoryApi'
import { inventoryError, statusCode } from '../utils/inventoryErrors'
import { PharmaceuticalItemForm } from './PharmaceuticalItemForm'

export function ItemEditor({ id }: { id?: string }) {
  const create = id === undefined
  const valid =
    create || (/^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)))
  const categories = useCategories()
  const load = useCallback(
    () =>
      create || !valid
        ? Promise.resolve(null)
        : inventoryApi.getItem(Number(id)),
    [create, valid, id],
  )
  const resource = useResource(`item:${id ?? 'new'}`, load)
  const item = resource.data
  const missing =
    !valid || statusCode(resource.error) === 404 || item?.is_archived
  return (
    <>
      <PageHeader
        eyebrow="Clinic inventory"
        title={create ? 'Add New Item' : 'Edit Item'}
        description={
          create
            ? 'Record a pharmaceutical item for the clinic inventory. All six fields are required.'
            : 'Update an existing pharmaceutical item. Only changed fields are submitted.'
        }
      />
      {missing ? (
        <EmptyState
          title="Item unavailable"
          description="This item does not exist in active inventory, is archived, or has an invalid identifier."
          action={
            <Link to="/items" className="ui-button ui-button--secondary">
              Return to All Items
            </Link>
          }
        />
      ) : resource.error ? (
        <ErrorState
          title="Unable to load item"
          description={inventoryError(resource.error)}
          onRetry={resource.refresh}
        />
      ) : resource.pending ? (
        <LoadingState label="Loading item…" />
      ) : null}
      {categories.error && (
        <ErrorState
          title="Unable to load categories"
          description={inventoryError(categories.error)}
          onRetry={categories.refresh}
        />
      )}
      {!categories.error && categories.pending && (
        <LoadingState label="Loading categories…" />
      )}
      {valid &&
        !missing &&
        !resource.error &&
        !resource.pending &&
        categories.data && (
          <PharmaceuticalItemForm
            key={item?.id ?? 'new'}
            item={item ?? undefined}
            categories={categories.data}
          />
        )}
    </>
  )
}
