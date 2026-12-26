import { Icon } from './Icon'
import './module-stats.css'

type Metric = [name: string, value: number | string, icon: string, color?: 'blue' | 'mint' | 'violet' | 'gold']

export function ModuleStats({ name, metrics }: { name: string; metrics: Metric[] }) {
  return <section className="card module-stats" aria-label={name + '统计'}>
    {metrics.map(([label, value, icon, color = 'blue']) => <div key={label} className={color}>
      <span className="tile"><Icon name={icon} /></span>
      <dl><dt>{label}</dt><dd>{value}</dd></dl>
    </div>)}
  </section>
}
