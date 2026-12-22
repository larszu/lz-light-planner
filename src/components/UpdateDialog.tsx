import React, { useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import { useTranslation, format } from '../i18n';
import { checksOnStart, setChecksOnStart, updatesBridge, type UpdateCheck, type UpdateStep } from '../lib/updates';

interface Props {
  /** Ergebnis der Pruefung beim Start; ohne es prueft der Dialog selbst. */
  initial?: UpdateCheck;
  onSaveProject: () => void;
  onClose: () => void;
}

type Phase = 'checking' | 'result' | 'downloading' | 'ready' | 'download-failed' | 'install-failed' | 'restarting';

// Pruefen, Laden, Neustarten: drei Schritte, jeder mit eigenem Knopf (#196).
const UpdateDialog: React.FC<Props> = ({ initial, onSaveProject, onClose }) => {
  const { t, language } = useTranslation();
  const [check, setCheck] = useState<UpdateCheck | undefined>(initial);
  const [phase, setPhase] = useState<Phase>(initial ? (initial.ready ? 'ready' : 'result') : 'checking');
  const [percent, setPercent] = useState(0);
  const [detail, setDetail] = useState<string | undefined>();
  const [onStart, setOnStart] = useState(checksOnStart);
  const bridge = updatesBridge();
  const offen = useRef(true);

  useEffect(() => {
    offen.current = true;
    return () => { offen.current = false; };
  }, []);

  useEffect(() => bridge?.onEvent((e) => {
    if (e.kind === 'progress') setPercent(e.percent);
    else { setDetail(e.message); setPhase('install-failed'); }
  }), [bridge]);

  useEffect(() => {
    if (initial || !bridge) return;
    void bridge.check().then((r) => {
      if (!offen.current) return;
      setCheck(r);
      setPhase(r.ready ? 'ready' : 'result');
    });
  }, [bridge, initial]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  if (!bridge) return null;

  const grund = (r: UpdateStep) => (r.reason === 'signature'
    ? t('upd.badSignature', 'The signature of the loaded file could not be confirmed. The app does not start it.') : r.message);
  const download = async () => {
    setPercent(0);
    setDetail(undefined);
    setPhase('downloading');
    const r = await bridge.download();
    if (!offen.current) return;
    setDetail(grund(r));
    setPhase(r.ok ? 'ready' : 'download-failed');
  };
  const install = async () => {
    setPhase('restarting');
    const r = await bridge.install();
    if (!r.ok && offen.current) { setDetail(grund(r)); setPhase('install-failed'); }
  };
  const version = check?.latest ?? '';
  const openRelease = () => { void bridge.openRelease(check?.latest); };

  const releasePage = (
    <button className="btn-secondary" onClick={openRelease}>{t('upd.releasePage', 'Open release page')}</button>
  );
  const later = <button className="btn-secondary" onClick={onClose}>{t('upd.later', 'Later')}</button>;
  const close = <button className="btn-primary" onClick={onClose}>{t('about.close', 'Close')}</button>;

  let title = t('upd.title', 'Updates');
  let body: React.ReactNode;
  let actions: React.ReactNode = close;

  if (phase === 'checking') {
    body = <p>{t('upd.checking', 'Looking for a newer version …')}</p>;
  } else if (phase === 'downloading') {
    title = format(t('upd.downloading', 'Loading version {version}'), { version });
    body = (
      <>
        <progress className="update-progress" max={100} value={percent} aria-label={title} />
        <p className="dialog-hint">{t('upd.downloadingHint', 'You can keep working. Nothing is installed until you restart.')}</p>
      </>
    );
    actions = <button className="btn-secondary" onClick={onClose}>{t('upd.hide', 'Hide')}</button>;
  } else if (phase === 'ready' || phase === 'restarting') {
    title = format(t('upd.ready', 'Version {version} is ready'), { version });
    body = <p>{t('upd.readyBody', 'The app closes for the installation and opens again. Save your project first; unsaved changes are lost.')}</p>;
    actions = (
      <>
        {later}
        <button className="btn-secondary" onClick={onSaveProject}>{t('upd.save', 'Save project…')}</button>
        <button className="btn-primary" disabled={phase === 'restarting'} onClick={() => void install()}>{t('upd.restart', 'Install and restart')}</button>
      </>
    );
  } else if (phase === 'download-failed') {
    title = t('upd.downloadFailed', 'The update could not be loaded');
    body = <p>{t('upd.downloadFailedBody', 'Your installed version is unchanged. Try again, or load the installer from the release page.')}</p>;
    actions = <>{later}{releasePage}<button className="btn-primary" onClick={() => void download()}>{t('upd.retry', 'Try again')}</button></>;
  } else if (phase === 'install-failed') {
    title = t('upd.installFailed', 'The update was not installed');
    body = <p>{t('upd.installFailedBody', 'Your installed version keeps working. Load the installer from the release page and run it yourself.')}</p>;
    actions = <>{later}{releasePage}</>;
  } else if (check?.state === 'available') {
    title = format(t('upd.available', 'Version {version} is available'), { version });
    const datum = check.releaseDate && !Number.isNaN(Date.parse(check.releaseDate))
      ? new Date(check.releaseDate).toLocaleDateString(language) : undefined;
    body = (
      <>
        <p className="dialog-hint">
          {format(t('upd.installed', 'You have version {version}.'), { version: check.current })}
          {datum ? ` ${format(t('upd.released', 'Released on {date}.'), { date: datum })}` : ''}
        </p>
        {check.notes && <pre className="update-notes">{check.notes}</pre>}
        {check.manual === 'mac' && <p>{t('upd.manualMac', 'On the Mac the app cannot replace itself. Load the new version from the release page and drag it into your Applications folder. Your projects and settings stay.')}</p>}
        {check.manual === 'portable' && <p>{t('upd.manualPortable', 'The portable version cannot replace itself. Load the new file from the release page and start it instead of the old one. Your projects and settings stay.')}</p>}
        {check.manual === 'unsigned' && <p>{t('upd.manualUnsigned', 'This build is not signed, so the app loads and starts no installer. Get the new version from the release page and run it yourself. Your projects and settings stay.')}</p>}
        {check.manual === 'other' && <p>{t('upd.manualOther', 'On this system the app cannot replace itself. Load the new version from the release page.')}</p>}
      </>
    );
    actions = check.manual
      ? <>{later}<button className="btn-primary" onClick={openRelease}>{t('upd.releasePage', 'Open release page')}</button></>
      : <>{later}<button className="btn-primary" onClick={() => void download()}>{t('upd.download', 'Download')}</button></>;
  } else if (check?.state === 'current') {
    title = t('upd.current', 'You are up to date');
    body = <p>{format(t('upd.installed', 'You have version {version}.'), { version: check.current })}</p>;
  } else if (check?.state === 'offline') {
    title = t('upd.offline', 'No connection');
    body = <p>{t('upd.offlineBody', 'The app cannot reach GitHub right now. Everything else keeps working; check again later.')}</p>;
  } else if (check?.state === 'unsupported') {
    body = <p>{t('upd.unsupported', 'Updates are checked in the installed app only.')}</p>;
  } else {
    title = t('upd.failed', 'The check did not work');
    body = <p>{t('upd.failedBody', 'You can look for a newer version on the release page.')}</p>;
    actions = <>{releasePage}{close}</>;
  }

  const message = phase === 'download-failed' || phase === 'install-failed' ? detail
    : phase === 'result' && check?.state === 'failed' ? check.message : undefined;

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal update-modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <h3><Icon name="import" size={14} />{title}</h3>
        <div aria-live="polite">{body}</div>
        {message && <p className="dialog-hint update-detail">{message}</p>}
        {(phase === 'checking' || phase === 'result') && check?.state !== 'unsupported' && (
          <label className="checkbox-field">
            <input type="checkbox" checked={onStart} onChange={(e) => { setOnStart(e.target.checked); setChecksOnStart(e.target.checked); }} />
            {t('upd.onStart', 'Look for updates at every start')}
          </label>
        )}
        <div className="modal-actions">{actions}</div>
      </div>
    </div>
  );
};

export default UpdateDialog;
