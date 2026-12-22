import React, { useMemo } from 'react';
import type { CameraView, Ceiling, Person, PlacedFixture, StageElement, Wall } from '../types';
import type { SunSurfaceInput } from '../core/lightCalc';
import { facePoint, footcandles, readSubject, stopsOff } from '../core/subjectMeter';
import { format, useTranslation } from '../i18n';

interface Props {
  person: Person;
  fixtures: PlacedFixture[];
  stageElements: StageElement[];
  walls: Wall[];
  ceilings: Ceiling[];
  cameras: CameraView[];
  sun: SunSurfaceInput | null;
}

const SubjectMeter: React.FC<Props> = ({ person, fixtures, stageElements, walls, ceilings, cameras, sun }) => {
  const { t, language } = useTranslation();
  const at = useMemo(() => facePoint(person, stageElements), [person, stageElements]);
  const r = useMemo(() => readSubject(at, fixtures, sun, walls, ceilings), [at, fixtures, sun, walls, ceilings]);
  const zahl = (n: number, stellen = 0) =>
    n.toLocaleString(language, { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
  const name = (id: string) => {
    const f = fixtures.find((x) => x.id === id);
    if (!f) return '';
    return [f.unitNumber ?? (f.channel !== undefined ? `#${f.channel}` : ''), f.purpose || f.fixture.name].filter(Boolean).join(' ');
  };
  const blenden = (n: number) => {
    const betrag = zahl(Math.abs(n), 1);
    if (Math.abs(n) < 0.05) return t('meter.exact', 'correctly exposed');
    return format(n > 0 ? t('meter.over', '{n} stops over') : t('meter.under', '{n} stops under'), { n: betrag });
  };
  const messbar = cameras.filter((c) => c.exposure);

  return (
    <div className="prop-section">
      <span className="prop-section-title">{t('meter.title', 'Light at the face')}</span>
      {r.total < 0.5 ? (
        <div className="prop-derived">{t('meter.none', 'No light reaches the face from the direction it looks.')}</div>
      ) : (
        <>
          <table className="calc-table meter-table">
            <tbody>
              {r.lamps.map((l) => (
                <tr key={l.id}><td>{name(l.id)}</td><td>{zahl(l.lux)} lx</td><td>{zahl(footcandles(l.lux), 1)} fc</td></tr>
              ))}
              {r.sun >= 0.5 && (
                <tr><td>{t('meter.sun', 'Sun')}</td><td>{zahl(r.sun)} lx</td><td>{zahl(footcandles(r.sun), 1)} fc</td></tr>
              )}
              <tr className="calc-result">
                <td>{t('meter.total', 'Total')}</td><td><b>{zahl(r.total)} lx</b></td><td>{zahl(footcandles(r.total), 1)} fc</td>
              </tr>
              {messbar.map((c, i) => {
                const s = stopsOff(r.total, c.exposure!);
                return (
                  <tr key={c.id}>
                    <td>{c.label || `${t('prop.camera', 'Camera')} ${i + 1}`}</td>
                    <td colSpan={2}>{s === undefined ? '–' : blenden(s)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {r.ratio !== undefined && (
            <div className="prop-derived">{format(t('meter.ratio', 'Strongest fixture to all others: {n} : 1'), { n: zahl(r.ratio, 1) })}</div>
          )}
          {cameras.length > 0 && messbar.length === 0 && (
            <div className="prop-derived">{t('meter.noCamera', 'Enter the exposure of a camera to see the stops over or under.')}</div>
          )}
        </>
      )}
      <div className="prop-derived">
        {format(t('meter.note', 'Read at {z} m, meter facing where the person looks. Fixtures count in a straight line: walls and flags do not block them here, reflections are not included.'), { z: zahl(at.z, 2) })}
      </div>
    </div>
  );
};

export default SubjectMeter;
