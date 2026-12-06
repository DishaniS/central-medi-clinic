import type { CSSProperties, RefObject } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { ExpiryStatusBadge } from './ExpiryStatusBadge'
import { getExpiryPresentation } from '../utils/expiryPresentation'
import { formatDateOnly } from '../utils/dateFormatting'
import type { PharmaceuticalItem } from '../types/inventory'

function recordStyle(item: PharmaceuticalItem): CSSProperties {
  const presentation = getExpiryPresentation(
    item.expiry_status,
    item.remaining_days,
  )
  return {
    backgroundColor: presentation.rowBackground,
    color: presentation.textColor,
  }
}
function Actions({
  item,
  returnTo,
  onSelect,
  actionRef,
}: {
  item: PharmaceuticalItem
  returnTo: string
  onSelect: (item: PharmaceuticalItem, trigger: HTMLButtonElement) => void
  actionRef: RefObject<HTMLButtonElement | null>
}) {
  return (
    <div className="record-actions">
      {!item.is_archived && (
        <Link
          className="record-action"
          to={`/items/${item.id}/edit`}
          state={{ returnTo }}
          aria-label={`Edit ${item.brand_name}`}
        >
          Edit
        </Link>
      )}
      <Button
        className="record-action"
        variant="ghost"
        onClick={(event) => {
          actionRef.current = event.currentTarget
          onSelect(item, event.currentTarget)
        }}
        aria-label={`${item.is_archived ? 'Restore' : 'Archive'} ${item.brand_name}`}
      >
        {item.is_archived ? 'Restore' : 'Archive'}
      </Button>
    </div>
  )
}
type RecordsProps = {
  items: PharmaceuticalItem[]
  returnTo: string
  onSelect: (item: PharmaceuticalItem, trigger: HTMLButtonElement) => void
  actionRef: RefObject<HTMLButtonElement | null>
}
export function InventoryTable(props: RecordsProps) {
  return (
    <div
      className="inventory-table-scroll"
      role="region"
      aria-label="Pharmaceutical inventory table"
      tabIndex={0}
    >
      <table className="inventory-table">
        <caption className="sr-only">
          Pharmaceutical inventory ordered by the selected server sort
        </caption>
        <thead>
          <tr>
            {[
              'Category',
              'Brand / Generic Name',
              'Manufacturing Date',
              'Expiry Date',
              'Remaining Expiry Units',
              'Expiry Status / Remaining Days',
              'Actions',
            ].map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.items.map((item) => (
            <tr
              key={item.id}
              style={recordStyle(item)}
              data-expiry-status={item.expiry_status}
            >
              <td>
                {item.category_name}
                {item.is_archived && (
                  <strong className="archived-label">Archived</strong>
                )}
              </td>
              <th scope="row">
                <span className="record-brand">{item.brand_name}</span>
                <span className="record-generic">{item.generic_name}</span>
              </th>
              <td>
                <time dateTime={item.manufacturing_date}>
                  {formatDateOnly(item.manufacturing_date)}
                </time>
              </td>
              <td>
                <time dateTime={item.expiry_date}>
                  {formatDateOnly(item.expiry_date)}
                </time>
              </td>
              <td>{item.remaining_expiry_units}</td>
              <td>
                <ExpiryStatusBadge
                  expiry_status={item.expiry_status}
                  remaining_days={item.remaining_days}
                />
              </td>
              <td>
                <Actions {...props} item={item} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function InventoryCards(props: RecordsProps) {
  return (
    <div
      className="inventory-cards"
      aria-label="Pharmaceutical inventory cards"
    >
      {props.items.map((item) => (
        <article
          key={item.id}
          className="inventory-card"
          style={recordStyle(item)}
          data-expiry-status={item.expiry_status}
          aria-label={item.brand_name}
        >
          <div className="record-card-heading">
            <div>
              <p className="record-category">{item.category_name}</p>
              <h2>{item.brand_name}</h2>
              <p>{item.generic_name}</p>
            </div>
            {item.is_archived && (
              <strong className="archived-label">Archived</strong>
            )}
          </div>
          <ExpiryStatusBadge
            expiry_status={item.expiry_status}
            remaining_days={item.remaining_days}
          />
          <dl>
            <div>
              <dt>Expiry Date</dt>
              <dd>
                <time dateTime={item.expiry_date}>
                  {formatDateOnly(item.expiry_date)}
                </time>
              </dd>
            </div>
            <div>
              <dt>Manufacturing Date</dt>
              <dd>
                <time dateTime={item.manufacturing_date}>
                  {formatDateOnly(item.manufacturing_date)}
                </time>
              </dd>
            </div>
            <div className="record-units">
              <dt>Remaining Expiry Units</dt>
              <dd>{item.remaining_expiry_units}</dd>
            </div>
          </dl>
          <Actions {...props} item={item} />
        </article>
      ))}
    </div>
  )
}
