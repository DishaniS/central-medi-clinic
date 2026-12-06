import { useParams } from 'react-router-dom'
import { ItemEditor } from '../features/inventory/components/ItemEditor'
export function EditItemPage() {
  const { id } = useParams()
  return <ItemEditor key={id} id={id} />
}
