import { Card } from '../components/ui/Card'
import { PageHeader } from '../components/ui/Page'
import { EmptyState } from '../components/ui/States'
import type { IconName } from '../components/ui/Icon'

export function DevelopmentPage({
  title,
  description,
  icon,
}: {
  title: string
  description: string
  icon: IconName
}) {
  return (
    <>
      <PageHeader
        eyebrow="Clinic inventory"
        title={title}
        description={description}
      />
      <Card>
        <EmptyState
          title={`${title} under development`}
          description="This workspace is being prepared. Its inventory features will be available in a future phase."
          icon={icon}
        />
      </Card>
    </>
  )
}
