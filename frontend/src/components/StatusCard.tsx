interface StatusCardProps {
  label: string
  value: string
  description: string
  tone: 'green' | 'red' | 'neutral'
}
export function StatusCard({
  label,
  value,
  description,
  tone,
}: StatusCardProps) {
  return (
    <section className="ui-card connection-card">
      <h2>{label}</h2>
      <p className={`connection-value connection-value--${tone}`}>{value}</p>
      <p className="connection-description">{description}</p>
    </section>
  )
}
