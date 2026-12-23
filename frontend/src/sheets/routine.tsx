import { glyphOf, GLYPH_GROUPS, GLYPH_LABELS } from '../lib/glyphs.ts'
import { useUI } from '../store/useUI.ts'
import Icon, { ICON_NAMES } from '../components/Icon.tsx'
import { t } from '../lib/i18n.ts'

export const glyphPicker = (current: string, onPick: (icon: string) => void) => {
  const cur = glyphOf(current, ICON_NAMES)
  return useUI.getState().openSheet(close => (
    <>
      <h3>{t('Pick an icon')}</h3>
      {GLYPH_GROUPS.map(g => (
        <div key={g.key} className="glyph-group">
          <div className="sect-t">{t(g.key)}</div>
          <div className="glyph-grid">
            {g.items.map(n => (
              <button
                key={n}
                className={'glyph-cell' + (n === cur ? ' on' : '')}
                onClick={() => { close(); onPick(n) }}
                aria-label={t(GLYPH_LABELS[n] || n)}
              >
                <Icon name={n} />
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="gap8" />
    </>
  ))
}
