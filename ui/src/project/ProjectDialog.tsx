import { useRef, useState } from 'react'
import type { ProjectInfo } from '../generated/ProjectInfo'
import { t } from '../i18n'
import { useDialogFocus } from '../useDialogFocus'

interface Props {
  project: ProjectInfo | null
  /** File of the open document, to mark it in the list. */
  currentPath: string | null
  /** The open document has changes or was never saved. */
  unsaved: boolean
  noteFolder: string | null
  onOpenFolder: () => void
  onOpenPacked: () => void
  onPack: () => void
  onOpenMap: (relative: string) => void
  onSaveHere: () => void
  onNotes: () => void
  onRename: (name: string) => void
  onLeave: () => void
  onClose: () => void
}

/**
 * The three ways of keeping work: a single map file, a project folder with
 * maps and notes, and a project file that carries such a folder around.
 */
export function ProjectDialog({ project, currentPath, unsaved, onOpenFolder, onOpenPacked, onPack, onOpenMap, onSaveHere, onNotes, onRename, onLeave, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [name, setName] = useState(project?.name ?? '')
  useDialogFocus(ref)
  const inProject = (rel: string) => !!project && !!currentPath && currentPath.replace(/\\/g, '/') === `${project.path.replace(/\\/g, '/')}/${rel}`
  const openIsHere = !!project && project.maps.some(inProject)
  return (
    <div className="palette-backdrop" onPointerDown={onClose}>
      <div className="export-dialog project-dialog" ref={ref} role="dialog" aria-modal="true" aria-label={t('project.title')} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header>
          <h2>{t('project.title')}</h2>
        </header>
        <div className="project-body">
          {project ? (
            <>
              <label className="field">
                <span>{t('project.name')}</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => name.trim() && name.trim() !== project.name && onRename(name.trim())}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                />
              </label>
              <p className="muted small project-path" title={project.path}>
                {project.path}
              </p>
              <h3>
                {t('project.maps')} ({project.maps.length})
              </h3>
              {project.maps.length ? (
                <ul className="project-maps">
                  {project.maps.map((rel) => (
                    <li key={rel}>
                      <button className={inProject(rel) ? 'on' : ''} aria-current={inProject(rel) ? 'true' : undefined} onClick={() => onOpenMap(rel)}>
                        {rel.replace(/\.mindmap$/i, '')}
                        {inProject(rel) && <small> · {t('project.open')}</small>}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">{t('project.noMaps')}</p>
              )}
              {!openIsHere && (
                <button className="mini" onClick={onSaveHere}>
                  {unsaved ? t('project.saveHere') : t('project.copyHere')}
                </button>
              )}
              <h3>
                {t('project.notes')} ({project.notes})
              </h3>
              <button className="mini" onClick={onNotes}>
                {t('project.showNotes')}
              </button>
              <h3>{t('project.share')}</h3>
              <p className="muted small">{t('project.shareHint')}</p>
              <div className="row">
                <button className="mini" onClick={onPack}>
                  {t('project.pack')}
                </button>
                <button className="mini" onClick={onLeave}>
                  {t('project.leave')}
                </button>
              </div>
            </>
          ) : (
            <>
              <p>{t('project.intro')}</p>
              <ul className="project-forms">
                <li>
                  <strong>{t('project.formFile')}</strong> {t('project.formFileText')}
                </li>
                <li>
                  <strong>{t('project.formFolder')}</strong> {t('project.formFolderText')}
                </li>
                <li>
                  <strong>{t('project.formPacked')}</strong> {t('project.formPackedText')}
                </li>
              </ul>
            </>
          )}
        </div>
        <footer>
          <button className="mini" onClick={onOpenFolder}>
            {project ? t('project.otherFolder') : t('project.openFolder')}
          </button>
          <button className="mini" onClick={onOpenPacked}>
            {t('project.openPacked')}
          </button>
          <span className="spacer" />
          <button className="mini primary" autoFocus onClick={onClose}>
            {t('help.close')}
          </button>
        </footer>
      </div>
    </div>
  )
}
