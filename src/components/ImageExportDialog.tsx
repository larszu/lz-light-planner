import React, { useEffect, useState } from 'react';
import type { CameraView } from '../types';
import { MIN_EDGE, resolveImageSize, type ImageSizeId, type PixelSize, type ViewSize } from '../core/imageSize';
import { format, useTranslation } from '../i18n';
import Icon from './Icon';

/** `null` steht fuer die Ansicht, wie sie gerade im Fenster ist. */
export type ImageView = string | null;

export interface ImageExportChoice {
  width: number;
  height: number;
  title: boolean;
  views: ImageView[];
}

interface Props {
  view: ViewSize;
  cameras: CameraView[];
  /** Wird gerendert; der Knopf sperrt, bis die Dateien uebergeben sind. */
  busy: boolean;
  error?: string;
  onApply: (choice: ImageExportChoice) => void;
  onCancel: () => void;
}

const ImageExportDialog: React.FC<Props> = ({ view, cameras, busy, error, onApply, onCancel }) => {
  const { t } = useTranslation();
  const [sizeId, setSizeId] = useState<ImageSizeId>('uhd');
  const [custom, setCustom] = useState<PixelSize>({ width: 3000, height: 2000 });
  const [title, setTitle] = useState(true);
  const [views, setViews] = useState<ImageView[]>([null]);
  const size = resolveImageSize(sizeId, view, custom);
  const px = (s: PixelSize) => `${s.width} × ${s.height}`;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onCancel]);

  const toggle = (v: ImageView, on: boolean) =>
    setViews((old) => (on ? [...old, v] : old.filter((x) => x !== v)));

  return (
    <div className="modal-overlay" onMouseDown={onCancel}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={t('img.title', 'Export image')} onMouseDown={(e) => e.stopPropagation()}>
        <h3><Icon name="export" size={14} />{t('img.title', 'Export image')}</h3>

        <div className="scale-input-row">
          <label htmlFor="img-size">{t('img.size', 'Image size')}</label>
          <select id="img-size" value={sizeId} onChange={(e) => setSizeId(e.target.value as ImageSizeId)}>
            <option value="window">{t('img.window', 'Like the window')} ({px(view)})</option>
            <option value="double">{t('img.double', 'Twice the window')} ({px({ width: view.width * 2, height: view.height * 2 })})</option>
            <option value="uhd">4K (3840 × 2160)</option>
            <option value="custom">{t('img.custom', 'Custom')}</option>
          </select>
        </div>
        {sizeId === 'custom' && (
          <div className="scale-input-row">
            <label htmlFor="img-width">{t('img.pixels', 'Width × height (px)')}</label>
            <input id="img-width" type="number" min={MIN_EDGE} max={view.max} value={custom.width || ''} onChange={(e) => setCustom((c) => ({ ...c, width: Number(e.target.value) }))} />
            <input aria-label={t('img.height', 'Height (px)')} type="number" min={MIN_EDGE} max={view.max} value={custom.height || ''} onChange={(e) => setCustom((c) => ({ ...c, height: Number(e.target.value) }))} />
          </div>
        )}

        {cameras.length > 0 && (
          <fieldset className="img-views">
            <legend>{t('img.views', 'Views')}</legend>
            <label><input type="checkbox" checked={views.includes(null)} onChange={(e) => toggle(null, e.target.checked)} /> {t('img.current', 'Current view')}</label>
            {cameras.map((c, i) => (
              <label key={c.id}>
                <input type="checkbox" checked={views.includes(c.id)} onChange={(e) => toggle(c.id, e.target.checked)} /> {c.label || `${t('prop.camera', 'Camera')} ${i + 1}`}
              </label>
            ))}
          </fieldset>
        )}

        <label className="scale-input-row">
          <input type="checkbox" checked={title} onChange={(e) => setTitle(e.target.checked)} />
          <span>{t('img.titleLine', 'Title line with project, view, date and version below the image')}</span>
        </label>

        <p className="scale-factor-hint" role="status">
          {error
            ?? (!size ? format(t('img.invalid', 'Enter a width and height of at least {n} px.'), { n: MIN_EDGE })
              : size.limited ? format(t('img.limited', 'The graphics card allows {max} px per edge. The image becomes {size}.'), { max: view.max, size: px(size) })
                : views.length > 1 ? format(t('img.zip', '{n} images in one ZIP file.'), { n: views.length }) : '')}
        </p>

        <div className="modal-actions">
          <button className="btn-secondary" onClick={onCancel}>{t('common.cancel', 'Cancel')}</button>
          <button
            className="btn-primary"
            disabled={busy || !size || views.length === 0}
            onClick={() => size && onApply({
              width: size.width, height: size.height, title,
              // Reihenfolge des Dialogs, nicht die des Anklickens.
              views: [null, ...cameras.map((c) => c.id)].filter((v) => views.includes(v)),
            })}
          >
            {busy ? t('img.rendering', 'Rendering …') : t('img.export', 'Export')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ImageExportDialog;
