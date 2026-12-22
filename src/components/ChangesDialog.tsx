import React, { useState } from 'react';
import type { ProjectData } from '../types';
import { diffProjects } from '../core/diff';
import { versionsFor, type ProjectVersion } from '../utils/versionStore';
import DiffView from './DiffView';
import Icon from './Icon';
import type { IconName } from './Icon';
import { useTranslation } from '../i18n';
import type { Translate } from '../core/text';

export interface LogEntry { time: number; label: string }
export interface Step { count: number; label: string }

interface Props {
  log: LogEntry[];
  undoSteps: Step[]; // newest action first; count = how many undos to reach it
  redoSteps: Step[]; // next redo first
  currentDoc: ProjectData;
  projectId: string;
  projectName: string;
  onJump: (dir: 'undo' | 'redo', count: number) => void;
  onSaveVersion: (label: string) => void;
  onClose: () => void;
}

type Tab = 'protokoll' | 'undo' | 'diff';
// Modulebene, also ohne Hook: jeder Reiter bekommt `t` beim Rendern.
const TABS: { id: Tab; label: (t: Translate) => string; icon: IconName }[] = [
  { id: 'protokoll', label: (t) => t('dlg.chg.tabLog', 'Log'), icon: 'tag' },
  { id: 'undo', label: (t) => t('dlg.chg.tabUndo', 'Undo steps'), icon: 'undo' },
  { id: 'diff', label: (t) => t('dlg.chg.tabDiff', 'Since last version'), icon: 'layers' },
];

/** Gebietsschema statt fester de-DE-Formatierung: 14:05:31 gegen 2:05:31 PM. */
const locale = (language: 'de' | 'en') => (language === 'en' ? 'en-GB' : 'de-DE');
const time = (ms: number, language: 'de' | 'en') =>
  new Date(ms).toLocaleTimeString(locale(language), { hour: '2-digit', minute: '2-digit', second: '2-digit' });

// "Verlauf & Änderungen": session activity log, an interactive undo timeline,
// and the diff to the last saved version — all the "what changed" views.
const ChangesDialog: React.FC<Props> = ({ log, undoSteps, redoSteps, currentDoc, projectId, projectName, onJump, onSaveVersion, onClose }) => {
  const { t, language } = useTranslation();
  const [tab, setTabState] = useState<Tab>(() => {
    try { const gespeichert = localStorage.getItem('lp-changes-tab'); if (gespeichert && TABS.some((x) => x.id === gespeichert)) return gespeichert as Tab; } catch { /* ignore */ }
    return 'undo';
  });
  const setTab = (id: Tab) => { setTabState(id); try { localStorage.setItem('lp-changes-tab', id); } catch { /* ignore */ } };
  const [label, setLabel] = useState('');

  const latest: ProjectVersion | undefined = versionsFor(projectId)[0];
  const diff = latest ? diffProjects(latest.doc, currentDoc, t) : null;
  const aktiv = TABS.find((x) => x.id === tab)!;
  const activeLabel = aktiv.label(t);

  const protokoll = (
    log.length === 0 ? <div className="tool-empty">{t('dlg.chg.noLog', 'Nothing has happened in this session yet.')}</div> : (
      <ul className="log-list">
        {[...log].reverse().map((e, i) => (
          <li key={i} className="log-item"><span className="log-time">{time(e.time, language)}</span><span className="log-label">{e.label}</span></li>
        ))}
      </ul>
    )
  );

  const undoPanel = (
    <div className="timeline">
      {redoSteps.length > 0 && (
        <>
          <div className="tl-head">{t('dlg.chg.redoHead', 'Redoable (Ctrl Y)')}</div>
          {[...redoSteps].reverse().map((s, i) => (
            <button key={'r' + i} className="tl-step redo" onClick={() => onJump('redo', s.count)} title={t('dlg.chg.redo', 'Redo')}>
              <Icon name="redo" size={13} /><span>{s.label}</span>
            </button>
          ))}
        </>
      )}
      <div className="tl-current"><span className="tl-dot" /> {t('dlg.chg.current', 'Current state')}</div>
      {undoSteps.length === 0 ? (
        <div className="tool-empty">{t('dlg.chg.noUndo', 'Nothing to undo.')}</div>
      ) : (
        <>
          <div className="tl-head">{t('dlg.chg.undoHead', 'Last steps (Ctrl Z)')}</div>
          {undoSteps.map((s, i) => (
            <button key={'u' + i} className="tl-step undo" onClick={() => onJump('undo', s.count)} title={t('dlg.chg.undoTo', 'Undo up to here')}>
              <Icon name="undo" size={13} /><span>{s.label}</span>
            </button>
          ))}
        </>
      )}
    </div>
  );

  const diffPanel = !latest ? (
    <div className="diff-noversion">
      <div className="tool-empty">{t('dlg.chg.noVersion', 'No saved version yet. Save the current state to compare against it later.')}</div>
      <div className="ver-save">
        <input value={label} placeholder={t('dlg.chg.namePh', 'Name this version…')} onChange={(e) => setLabel(e.target.value)} />
        <button className="btn-primary" onClick={() => { onSaveVersion(label); setLabel(''); }}><Icon name="save" size={14} /> {t('dlg.chg.save', 'Save')}</button>
      </div>
    </div>
  ) : (
    <>
      <div className="diff-summary">
        {/* Der Plural stand als angehaengtes „en" im JSX. Das geht nur im
            Deutschen auf; Englisch braucht ein anderes Wort, andere Sprachen
            mehr als zwei Formen. Zwei ganze Woerter statt einer Endung. */}
        <b>{diff!.total}</b> {diff!.total === 1 ? t('dlg.chg.changeOne', 'change') : t('dlg.chg.changeMany', 'changes')} {t('dlg.chg.since', 'since')} „{latest.label}" ({new Date(latest.savedAt).toLocaleString(locale(language), { dateStyle: 'short', timeStyle: 'short' })})
        <button className="btn-secondary diff-snap" onClick={() => { onSaveVersion(label || `${t('dlg.chg.stateAt', 'State')} ${new Date().toLocaleString(locale(language))}`); setLabel(''); }}><Icon name="save" size={13} /> {t('dlg.chg.saveNow', 'Save now')}</button>
      </div>
      {/* B-21: „Keine Änderungen" nur, wenn AUCH die acht nicht
          aufgeschlüsselten Kategorien gleich sind. Sonst ist der Satz keine
          Lücke in der Anzeige, sondern eine Falschaussage. */}
      {diff!.total === 0 && diff!.unnamed.length === 0
        ? <div className="rig-clean">✓ {t('dlg.chg.noChanges', 'No changes since the last version.')}</div>
        : <DiffView diff={diff!} />}
    </>
  );

  const panels: Record<Tab, React.ReactNode> = { protokoll, undo: undoPanel, diff: diffPanel };

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal tool-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="tool-head">
          <h3><Icon name={aktiv.icon} size={18} /> {activeLabel} <span className="th-sub">· {projectName || t('dlg.chg.untitled', 'Lighting plan')}</span></h3>
          <button className="fp-icon-btn fp-close" onClick={onClose} title={t('common.close', 'Close')}>✕</button>
        </div>
        <div className="tool-body">
          <nav className="tool-nav">
            {TABS.map((reiter) => (
              <button key={reiter.id} className={tab === reiter.id ? 'on' : ''} onClick={() => setTab(reiter.id)}>
                <Icon name={reiter.icon} size={16} /><span>{reiter.label(t)}</span>
                {reiter.id === 'diff' && diff && diff.total + diff.unnamed.length > 0 && <span className="nav-badge warn">{diff.total + diff.unnamed.length}</span>}
              </button>
            ))}
          </nav>
          <div className="tool-content">{panels[tab]}</div>
        </div>
      </div>
    </div>
  );
};

export default ChangesDialog;
