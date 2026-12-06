import { Link } from 'react-router-dom'
import { Card } from '../components/ui/Card'
import { PageHeader } from '../components/ui/Page'
import { EmptyState } from '../components/ui/States'

export function NotFoundPage() {
  return (
    <>
      <PageHeader
        title="Page not found"
        description="This address does not match a page in your clinic workspace."
      />
      <Card>
        <EmptyState
          title="Let’s get you back"
          description="Use the navigation or return to your dashboard."
          action={
            <Link className="ui-button ui-button--primary" to="/">
              Go to Dashboard
            </Link>
          }
        />
      </Card>
    </>
  )
}
