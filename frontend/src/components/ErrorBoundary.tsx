import { Component } from 'react'
import type { ReactNode } from 'react'
import { useStore } from '../store/useStore.ts'
import { reportRefusal } from './refusal.ts'
import { t } from '../lib/i18n.ts'
import Icon from './Icon.tsx'
import { Button } from './ui.tsx'

interface ErrorBoundaryProps { children?: ReactNode }
interface ErrorBoundaryState { failed: boolean, confirming: boolean }

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { failed: false, confirming: false }
    this.discard = this.discard.bind(this)
  }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(err: unknown) { console.error('Sky render error:', err) }

  discard() {
    if (!this.state.confirming) { this.setState({ confirming: true }); return }
    reportRefusal(useStore.getState().act({ type: 'discard' }))
    location.reload()
  }

  render() {
    if (!this.state.failed) return this.props.children
    const active = useStore.getState().S.active
    return (
      <div className="narrow">
        <div className="empty error-empty">
          <div className="ico"><Icon name="info" /></div>
          <div className="error-t d">{t('Something went wrong')}</div>
          {t('This screen could not be drawn. Your data is safe on this device.')}
        </div>
        <Button variant="primary" icon="reset" onClick={() => location.reload()}>{t('Reload Sky')}</Button>
        {active && <>
          <div className="gap8" />
          <Button variant="danger" icon="trash" onClick={this.discard}>
            {this.state.confirming ? t('Tap again to discard') : t('Discard the running workout')}
          </Button>
        </>}
      </div>
    )
  }
}
