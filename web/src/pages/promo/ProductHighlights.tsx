import { Card, CardBody, CardHeader } from '@fastrd/ui-react'
import { ArrowDown, Check, Plug, Terminal } from 'lucide-react'
import { text as t } from '../../shared/copy'
import { products, type Product } from '../../shared/products'

export function ProductHighlights({ product, details }: { product: Product; details?: boolean }) {
  return <Card className="story-highlights">
    <CardHeader className="story-highlights-header">
      <span className="story-feature-mark"><product.Icon size={24} aria-hidden="true" /></span>
      <div><h3>{product.name}</h3><p>{details ? t('promo.product.highlightLabel') : product.category}</p></div>
    </CardHeader>
    <CardBody className="story-highlights-body">
      <ul>
        {product.features.map(feature => <li key={feature.title}>
          <Check size={16} aria-hidden="true" />
          <div><strong>{feature.title}</strong>{details && <p>{feature.body}</p>}</div>
        </li>)}
      </ul>
    </CardBody>
  </Card>
}

export function HarnessConnection() {
  const apps = products.filter(product => ['write', 'ppt', 'figure'].includes(product.id))
  return <Card className="story-harness-connection">
    <CardHeader className="story-harness-header">
      <span className="story-feature-mark"><Plug size={23} aria-hidden="true" /></span>
      <h3>{t('products.harness.diagram.title')}</h3>
    </CardHeader>
    <CardBody className="story-harness-body">
      <div className="story-harness-layer">
        <span>{t('products.harness.diagram.apps')}</span>
        <div>{apps.map(app => <strong key={app.id}><app.Icon size={15} aria-hidden="true" />{app.name}</strong>)}</div>
      </div>
      <ArrowDown className="story-harness-arrow" size={17} aria-hidden="true" />
      <div className="story-harness-layer story-harness-layer--bridge">
        <span>{t('products.harness.diagram.bridge')}</span>
        <div><strong><Plug size={16} aria-hidden="true" />FastHarness</strong></div>
      </div>
      <ArrowDown className="story-harness-arrow" size={17} aria-hidden="true" />
      <div className="story-harness-layer">
        <span>{t('products.harness.diagram.providers')}</span>
        <div><strong><Terminal size={15} aria-hidden="true" />Codex</strong><strong><Terminal size={15} aria-hidden="true" />Claude Code</strong></div>
      </div>
    </CardBody>
  </Card>
}
