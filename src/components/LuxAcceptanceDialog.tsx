import React, { useEffect, useMemo, useState } from 'react';
import type { LuxPoint, LuxSeries, Person, Scene, StageElement } from '../types';
import {
  acceptanceTable, addReading, compare, countSeries, currentReading, DEFAULT_TOLERANCE,
  lightKey, plannedLux, sceneFixtures, type LightState, type Verdict,
} from '../core/luxAcceptance';
import { facePoint } from '../core/subjectMeter';
import { documentFingerprint, stampForStand } from '../core/documentStamp';
import { tableToCsv } from '../core/documentTables';
import { format, useTranslation } from '../i18n';
import Icon from './Icon';

interface Props {
  series: LuxSeries[];
  scenes: Scene[];
  persons: Person[];
  stageElements: StageElement[];
  light: LightState;
  projectName: string;
  /** Messreihe, die beim Oeffnen gezeigt wird (nach dem Setzen im Plan). */
  initialSeriesId?: string;
  onChange: (next: LuxSeries[]) => void;
  /** Schliesst den Dialog; der naechste Klick im Plan legt den Punkt an. */
  onPlaceInPlan: (seriesId: string) => void;
  onExport: (blob: Blob, name: string) => void;
  onClose: () => void;
}

const neueId = (art: string) => `${art}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Zahlenfeld, das eine leere Eingabe als „kein Wert" behaelt statt als 0. */
const Num: React.FC<{
  label: string; value: number | undefined; step: number; min?: number; unit?: string;
  onChange: (v: number | undefined) => void;
}> = ({ label, value, step, min, unit, onChange }) => (
  <label className="lux-field">
    <span>{label}</span>
    <span className="lux-unit">
      <input
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        value={value ?? ''}
        onChange={(e) => {
          if (e.target.value === '') { onChange(undefined); return; }
          const v = Number(e.target.value);
          if (Number.isFinite(v) && (min === undefined || v >= min)) onChange(v);
        }}
      />
      {unit && <em>{unit}</em>}
    </span>
  </label>
);

const mitVorzeichen = (n: number, stellen: number, sprache: string): string => {
  const betrag = Number(Math.abs(n).toFixed(stellen));
  const s = betrag.toLocaleString(sprache, { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
  return betrag === 0 ? s : `${n > 0 ? '+' : '−'}${s}`;
};

const LuxAcceptanceDialog: React.FC<Props> = ({
  series, scenes, persons, stageElements, light, projectName, initialSeriesId, onChange, onPlaceInPlan, onExport, onClose,
}) => {
  const { t, language } = useTranslation();
  const [seriesId, setSeriesId] = useState(initialSeriesId ?? series[0]?.id);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const active = series.find((s) => s.id === seriesId) ?? series[0];

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  // Der Lichtstand haengt an der Szene, nicht am gerade Eingestellten: sonst
  // machte das Umschalten einer anderen Szene jede Messung zum frueheren Stand.
  const lightOf = useMemo(() => {
    const cache = new Map<string, { light: LightState; key: string }>();
    return (s: LuxSeries) => {
      const k = s.sceneId ?? '';
      let hit = cache.get(k);
      if (!hit) {
        const l = { ...light, fixtures: sceneFixtures(light.fixtures, scenes.find((x) => x.id === s.sceneId)) };
        hit = { light: l, key: lightKey(l) };
        cache.set(k, hit);
      }
      return hit;
    };
  }, [light, scenes]);

  const verdictText: Record<Verdict, string> = {
    inside: t('lux.inside', 'within tolerance'),
    outside: t('lux.outside', 'outside tolerance'),
    open: t('lux.open', 'open'),
  };

  const patchSeries = (id: string, p: Partial<LuxSeries>) =>
    onChange(series.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const patchPoint = (s: LuxSeries, id: string, p: (q: LuxPoint) => LuxPoint) =>
    patchSeries(s.id, { points: s.points.map((q) => (q.id === id ? p(q) : q)) });

  const addSeries = () => {
    const s: LuxSeries = {
      id: neueId('lux'),
      name: format(t('lux.seriesName', 'Series {n}'), { n: series.length + 1 }),
      tolerance: DEFAULT_TOLERANCE,
      points: [],
    };
    onChange([...series, s]);
    setSeriesId(s.id);
  };
  const removeSeries = (s: LuxSeries) => {
    if (s.points.length > 0
      && !window.confirm(format(t('lux.removeSeriesConfirm', 'Delete “{name}” with all points and readings?'), { name: s.name }))) return;
    onChange(series.filter((x) => x.id !== s.id));
  };
  const addAtPerson = (s: LuxSeries, id: string) => {
    const p = persons.find((x) => x.id === id);
    if (!p) return;
    patchSeries(s.id, {
      points: [...s.points, {
        id: neueId('luxp'),
        name: p.label || t('lux.person', 'Person'),
        x: p.x, y: p.y,
        // Derselbe Messpunkt wie beim Belichtungsmesser am Motiv: Pose und Podest zaehlen.
        z: Math.round(facePoint(p, stageElements).z * 100) / 100,
        facing: p.facing ?? 270,
        readings: [],
      }],
    });
  };
  const removePoint = (s: LuxSeries, p: LuxPoint) => {
    if (p.readings.length > 0
      && !window.confirm(format(t('lux.removePointConfirm', 'Delete “{name}” with {n} reading(s)?'), { name: p.name, n: p.readings.length }))) return;
    patchSeries(s.id, { points: s.points.filter((q) => q.id !== p.id) });
  };
  const enter = (s: LuxSeries, p: LuxPoint) => {
    const roh = drafts[p.id]?.trim();
    if (!roh) return;
    const lux = Number(roh);
    if (!Number.isFinite(lux) || lux < 0) return;
    patchPoint(s, p.id, (q) => addReading(q, {
      id: neueId('luxr'), at: new Date().toISOString(), lux, plan: lightOf(s).key,
    }));
    setDrafts((d) => ({ ...d, [p.id]: '' }));
  };

  const exportCsv = () => {
    const table = acceptanceTable(series, scenes, (s) => lightOf(s).key, {
      header: [
        t('lux.h.series', 'Series'), t('lux.h.scene', 'Scene'), t('lux.h.point', 'Point'), 'X (m)', 'Y (m)',
        t('lux.h.height', 'Height (m)'), t('lux.h.facing', 'Sensor facing'), t('lux.h.target', 'Target (lx)'),
        t('lux.h.basis', 'Target from'), t('lux.h.actual', 'Measured (lx)'), t('lux.h.diff', 'Difference (lx)'),
        t('lux.h.percent', 'Deviation (%)'), t('lux.h.tolerance', 'Tolerance (%)'), t('lux.h.result', 'Result'),
        t('lux.h.at', 'Measured at'), t('lux.h.plan', 'Plan state'),
      ],
      currentLook: t('lux.currentLook', 'Current look'),
      missingScene: t('lux.missingScene', 'Scene deleted'),
      up: t('lux.up', 'up'),
      verdict: verdictText,
      basis: {
        heatmap: t('lux.basis.heatmap', 'plan (heat-map)'),
        direct: t('lux.basis.direct', 'plan (direct light)'),
        manual: t('lux.basis.manual', 'entered'),
      },
      planCurrent: t('lux.planCurrent', 'current'),
      planEarlier: t('lux.planEarlier', 'earlier plan'),
    });
    const stamp = stampForStand({
      project: projectName || t('lux.title', 'Lux acceptance'),
      current: documentFingerprint(table.header, table.rows),
      now: new Date(),
    });
    const name = (projectName || 'light-plan').replace(/[^\p{L}\p{N}.-]+/gu, '_');
    onExport(new Blob([`\uFEFF${tableToCsv(table, stamp)}`], { type: 'text/csv;charset=utf-8' }), `${name}_${t('lux.file', 'lux-acceptance')}.csv`);
  };

  const zeit = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(language, { dateStyle: 'short', timeStyle: 'short' });
  };

  const renderPoint = (s: LuxSeries, p: LuxPoint) => {
    const { light: l, key } = lightOf(s);
    const geplant = plannedLux(p, l);
    const last = currentReading(p, key);
    const c = compare(p.target, last?.lux, s.tolerance);
    const veraltet = p.targetBasis !== undefined && p.targetPlan !== key;
    return (
      <li key={p.id} className="lux-point">
        <div className="lux-row">
          <label className="lux-field lux-name">
            <span>{t('lux.point', 'Point')}</span>
            <input type="text" value={p.name} onChange={(e) => patchPoint(s, p.id, (q) => ({ ...q, name: e.target.value }))} />
          </label>
          <Num label="X" unit="m" step={0.1} value={p.x} onChange={(v) => v !== undefined && patchPoint(s, p.id, (q) => ({ ...q, x: v }))} />
          <Num label="Y" unit="m" step={0.1} value={p.y} onChange={(v) => v !== undefined && patchPoint(s, p.id, (q) => ({ ...q, y: v }))} />
          <Num label={t('lux.height', 'Height')} unit="m" step={0.1} min={0} value={p.z} onChange={(v) => v !== undefined && patchPoint(s, p.id, (q) => ({ ...q, z: v }))} />
          <label className="lux-field">
            <span>{t('lux.sensor', 'Sensor')}</span>
            <select
              value={p.facing === undefined ? 'up' : 'side'}
              onChange={(e) => patchPoint(s, p.id, (q) => {
                const { facing: _weg, ...rest } = q;
                return e.target.value === 'up' ? rest : { ...rest, facing: q.facing ?? 270 };
              })}
            >
              <option value="up">{t('lux.sensorUp', 'facing up')}</option>
              <option value="side">{t('lux.sensorSide', 'facing sideways')}</option>
            </select>
          </label>
          {p.facing !== undefined && (
            <Num label={t('lux.direction', 'Direction')} unit="°" step={15} value={p.facing} onChange={(v) => v !== undefined && patchPoint(s, p.id, (q) => ({ ...q, facing: ((v % 360) + 360) % 360 }))} />
          )}
          <button className="fp-icon-btn" title={t('lux.removePoint', 'Delete point')} aria-label={t('lux.removePoint', 'Delete point')} onClick={() => removePoint(s, p)}>
            <Icon name="trash" size={15} />
          </button>
        </div>

        <div className="lux-row">
          <Num
            label={t('lux.target', 'Target')} unit="lx" step={10} min={0} value={p.target}
            onChange={(v) => patchPoint(s, p.id, (q) => {
              const { target: _t, targetBasis: _b, targetPlan: _p, ...rest } = q;
              return v === undefined ? rest : { ...rest, target: v };
            })}
          />
          <button
            className="btn-secondary lux-take"
            title={geplant.basis === 'heatmap'
              ? t('lux.takeHeatmap', 'The heat-map value at this spot, including light reflected by walls and ceilings')
              : t('lux.takeDirect', 'Direct light only; reflections are not calculated for this height and direction')}
            onClick={() => patchPoint(s, p.id, (q) => ({ ...q, target: Math.round(geplant.lux), targetBasis: geplant.basis, targetPlan: key }))}
          >
            {format(t('lux.take', 'Take plan value ({n} lx)'), { n: Math.round(geplant.lux) })}
          </button>
          <label className="lux-field">
            <span>{t('lux.measured', 'Measured')}</span>
            <span className="lux-unit">
              <input
                type="number" inputMode="decimal" min={0} step={10}
                value={drafts[p.id] ?? ''}
                onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                onKeyDown={(e) => { if (e.key === 'Enter') enter(s, p); }}
              />
              <em>lx</em>
            </span>
          </label>
          <button className="btn-primary" disabled={!drafts[p.id]?.trim()} onClick={() => enter(s, p)}>
            {t('lux.enter', 'Add reading')}
          </button>
          <span className={`lux-verdict ${c.verdict}`}>
            {c.diff !== undefined && (
              <strong>
                {c.percent !== undefined ? `${mitVorzeichen(c.percent, 0, language)} %` : `${mitVorzeichen(c.diff, 0, language)} lx`}
              </strong>
            )}
            {c.diff !== undefined && c.percent === undefined ? t('lux.noPercent', 'target is 0 lx') : verdictText[c.verdict]}
          </span>
        </div>

        {veraltet && (
          <p className="dmxin-warn">
            {t('lux.targetOld', 'The light has changed since this target was taken from the plan. Take the plan value again if the new light is meant.')}
          </p>
        )}

        {p.readings.length > 0 && (
          <table className="dmxin-table">
            <thead>
              <tr>
                <th>{t('lux.h.at', 'Measured at')}</th>
                <th>{t('lux.h.target', 'Target (lx)')}</th>
                <th>{t('lux.h.actual', 'Measured (lx)')}</th>
                <th>{t('lux.h.diff', 'Difference (lx)')}</th>
                <th>{t('lux.h.percent', 'Deviation (%)')}</th>
                <th>{t('lux.h.result', 'Result')}</th>
              </tr>
            </thead>
            <tbody>
              {p.readings.map((r) => {
                const v = compare(r.target, r.lux, s.tolerance);
                const frueher = r.plan !== key;
                return (
                  <tr key={r.id} className={frueher ? 'lux-earlier' : undefined}>
                    <td>{zeit(r.at)}</td>
                    <td>{r.target === undefined ? '–' : Math.round(r.target)}</td>
                    <td>{Math.round(r.lux)}</td>
                    <td>{v.diff === undefined ? '–' : mitVorzeichen(v.diff, 0, language)}</td>
                    <td>{v.percent === undefined ? '–' : mitVorzeichen(v.percent, 1, language)}</td>
                    <td>{verdictText[v.verdict]}{frueher && ` · ${t('lux.planEarlier', 'earlier plan')}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </li>
    );
  };

  const n = active ? countSeries(active, lightOf(active).key) : null;

  return (
    <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal tool-modal lux-modal" role="dialog" aria-modal="true" aria-label={t('lux.title', 'Lux acceptance')}>
        <div className="tool-head">
          <h3><Icon name="heatmap" size={18} /> {t('lux.title', 'Lux acceptance')}</h3>
          <button className="fp-icon-btn fp-close" onClick={onClose} title={t('common.close', 'Close')}>✕</button>
        </div>
        <div className="lux-body">
          {!active ? (
            <div className="tool-empty-wrap">
              <p className="dialog-hint">
                {t('lux.empty', 'Compare planned and measured light at the same spot. A series holds the points of one scene and its tolerance.')}
              </p>
              <button className="btn-primary" onClick={addSeries}>{t('lux.addFirst', 'Create a series')}</button>
            </div>
          ) : (
            <>
              <div className="lux-tabs">
                {series.map((s) => (
                  <button key={s.id} className={`tb-btn ${s.id === active.id ? 'on' : ''}`} aria-pressed={s.id === active.id} onClick={() => setSeriesId(s.id)}>
                    {s.name || '–'}
                  </button>
                ))}
                <button className="tb-btn" onClick={addSeries}><Icon name="plus" size={13} /> {t('lux.addSeries', 'New series')}</button>
              </div>

              <div className="lux-row lux-head">
                <label className="lux-field lux-name">
                  <span>{t('lux.series', 'Series')}</span>
                  <input type="text" value={active.name} onChange={(e) => patchSeries(active.id, { name: e.target.value })} />
                </label>
                <label className="lux-field">
                  <span>{t('lux.h.scene', 'Scene')}</span>
                  <select
                    value={active.sceneId ?? ''}
                    onChange={(e) => patchSeries(active.id, { sceneId: e.target.value || undefined })}
                  >
                    <option value="">{t('lux.currentLook', 'Current look')}</option>
                    {active.sceneId && !scenes.some((x) => x.id === active.sceneId) && (
                      <option value={active.sceneId}>{t('lux.missingScene', 'Scene deleted')}</option>
                    )}
                    {scenes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </label>
                <Num label={t('lux.tolerance', 'Tolerance ±')} unit="%" step={1} min={0} value={active.tolerance} onChange={(v) => v !== undefined && patchSeries(active.id, { tolerance: v })} />
                <button className="fp-icon-btn" title={t('lux.removeSeries', 'Delete series')} aria-label={t('lux.removeSeries', 'Delete series')} onClick={() => removeSeries(active)}>
                  <Icon name="trash" size={15} />
                </button>
              </div>

              <div className="lux-row">
                <button className="btn-secondary" onClick={() => onPlaceInPlan(active.id)}><Icon name="plus" size={13} /> {t('lux.place', 'Set a point in the plan')}</button>
                {persons.length > 0 && (
                  <select aria-label={t('lux.atPerson', 'Point at a person’s face')} value="" onChange={(e) => addAtPerson(active, e.target.value)}>
                    <option value="">{t('lux.atPerson', 'Point at a person’s face')}</option>
                    {persons.map((p) => <option key={p.id} value={p.id}>{p.label || t('lux.person', 'Person')}</option>)}
                  </select>
                )}
                {n && active.points.length > 0 && (
                  <span className="lux-count">
                    {format(t('lux.count', '{i} within · {o} outside · {x} open'), { i: n.inside, o: n.outside, x: n.open })}
                  </span>
                )}
              </div>

              <ul className="lux-points">{active.points.map((p) => renderPoint(active, p))}</ul>
            </>
          )}
        </div>
        {series.some((s) => s.points.length > 0) && (
          <div className="modal-actions lux-foot">
            <button className="btn-secondary" onClick={exportCsv}><Icon name="export" size={12} /> CSV</button>
          </div>
        )}
      </div>
    </div>
  );
};

export default LuxAcceptanceDialog;
