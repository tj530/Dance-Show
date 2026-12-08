import React, { useMemo, useState } from 'react';
import {
  LABEL_TEMPLATES, labelSheetDocument, printHtml, effectiveSize, slotMap, bagKey, costumeKeyFor,
} from '../../utils/costumes';
import { bagCode, scanUrl, qrSvg } from '../../utils/pickupCodes';
import { tightsText } from '../../utils/costumeText';

const PREVIEW_SCALE = 0.6;

/**
 * Labels — one label per garment bag (one bag per dancer per class).
 * Prints onto standard Avery sheets straight from the browser.
 */
export default function LabelsPanel({ classes, lineup, data, api, showName }) {
  const template = data.settings.labelTemplate || '5163';
  const [chosen, setChosen] = useState(() => new Set(classes.map(c => c.key)));
  const [sort, setSort] = useState('class');          // class | dancer
  const [startAt, setStartAt] = useState(1);
  const [onlyReceived, setOnlyReceived] = useState(false);
  const [dancerFilter, setDancerFilter] = useState('');
  const [opts, setOpts] = useState({ slot: false, size: true, costume: true, show: true, bagCount: true, qr: true });
  const [testOutlines, setTestOutlines] = useState(false);
  const t = LABEL_TEMPLATES[template];
  const perSheet = t.cols * t.rows;

  const labels = useMemo(() => {
    const slots = slotMap(lineup);
    // Total bags per dancer across all classes, so each label can say "2 of 3 bags"
    const dancerClasses = new Map();
    classes.forEach(c => c.dancers.forEach(d => {
      if (!dancerClasses.has(d)) dancerClasses.set(d, []);
      dancerClasses.get(d).push(c.key);
    }));

    const out = [];
    for (const c of classes) {
      if (!chosen.has(c.key)) continue;
      for (const d of c.dancers) {
        if (dancerFilter && !d.toLowerCase().includes(dancerFilter.toLowerCase())) continue;
        const routinesForDancer = c.routines.filter(r => r.students.includes(d));
        if (onlyReceived && !routinesForDancer.every(r => data.assignments[r.title]?.[d]?.received)) continue;
        const accessories = [...new Set(routinesForDancer.flatMap(r => {
          const c = data.costumes[costumeKeyFor(data, r.title, d)];
          return [...(c?.sharedAccessories || []), c?.accessories?.trim(), c?.tightsNeeded === 'yes' ? tightsText(c).replace('Tights: ', 'tights (') + ')' : ''];
        }).filter(Boolean))].join('; ');
        const list = dancerClasses.get(d);
        out.push({
          dancer: d,
          className: c.key,
          accessories,
          showName: opts.show ? showName : '',
          bagCount: opts.bagCount ? list.length : 1,
          bagIndex: list.indexOf(c.key) + 1,
          qr: opts.qr && t.size !== 'sm' ? qrSvg(scanUrl(bagCode(bagKey(c.key, d)))) : '',
          lines: routinesForDancer.map(r => ({
            slot: opts.slot ? slots[r.id] : null,
            title: c.routines.length > 1 || r.title !== c.key ? r.title : '', // class name is already on the label
            costume: opts.costume ? data.costumes[costumeKeyFor(data, r.title, d)]?.name || '' : '',
            size: opts.size ? effectiveSize(data, r.title, d).size || '' : '',
          })),
        });
      }
    }
    if (sort === 'dancer') out.sort((a, b) => a.dancer.localeCompare(b.dancer) || a.bagIndex - b.bagIndex);
    return out;
  }, [classes, chosen, lineup, data, sort, onlyReceived, dancerFilter, opts, showName, t.size]);

  const previewDoc = useMemo(() => labelSheetDocument(labels, template, { startAt, outline: true }), [labels, template, startAt]);
  const sheets = Math.max(1, Math.ceil((labels.length + startAt - 1) / perSheet));

  const toggleClass = key => setChosen(prev => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const setOpt = (k, v) => setOpts(o => ({ ...o, [k]: v }));

  return (
    <div className="cos-two-col cos-labels">
      <div className="card cos-label-opts">
        <h2>Garment bag labels</h2>

        <div className="field-row">
          <label>Label sheet</label>
          <select value={template} onChange={e => { api.updateSettings({ labelTemplate: e.target.value }); setStartAt(1); }}>
            {Object.entries(LABEL_TEMPLATES).map(([id, tp]) => <option key={id} value={id}>{tp.name}</option>)}
          </select>
        </div>

        <div className="field-row">
          <label>Start at label # <span className="field-hint">reuse a partly used sheet</span></label>
          <input type="number" min="1" max={perSheet} value={startAt}
            onChange={e => setStartAt(Math.min(perSheet, Math.max(1, Number(e.target.value) || 1)))} />
        </div>

        <div className="field-row">
          <label>Order</label>
          <div className="btn-group">
            <button className={sort === 'class' ? 'active' : ''} onClick={() => setSort('class')}>By class</button>
            <button className={sort === 'dancer' ? 'active' : ''} onClick={() => setSort('dancer')}>By dancer</button>
          </div>
        </div>

        <div className="field-row">
          <label>On each label</label>
          <div className="cos-check-list">
            <label className="cos-inline-check"><input type="checkbox" checked={opts.size} onChange={e => setOpt('size', e.target.checked)} /> Size</label>
            <label className="cos-inline-check"><input type="checkbox" checked={opts.costume} onChange={e => setOpt('costume', e.target.checked)} /> Costume name</label>
            <label className="cos-inline-check"><input type="checkbox" checked={opts.slot} onChange={e => setOpt('slot', e.target.checked)} /> Show order #</label>
            <label className="cos-inline-check"><input type="checkbox" checked={opts.bagCount} onChange={e => setOpt('bagCount', e.target.checked)} /> "Bag 1 of 3" count</label>
            <label className="cos-inline-check"><input type="checkbox" checked={opts.show} onChange={e => setOpt('show', e.target.checked)} /> Show name</label>
            <label className="cos-inline-check" title={t.size === 'sm' ? 'Too small for a QR code — choose a bigger label sheet' : ''}>
              <input type="checkbox" checked={opts.qr && t.size !== 'sm'} disabled={t.size === 'sm'} onChange={e => setOpt('qr', e.target.checked)} />
              QR code for scan-to-pickup {t.size === 'sm' && <span className="field-hint">(not on 1" labels)</span>}
            </label>
          </div>
        </div>

        <div className="field-row">
          <label>Which bags</label>
          <input placeholder="Only dancers named…" value={dancerFilter} onChange={e => setDancerFilter(e.target.value)} />
          <label className="cos-inline-check"><input type="checkbox" checked={onlyReceived} onChange={e => setOnlyReceived(e.target.checked)} /> Only bags whose costumes are all received</label>
        </div>

        <div className="field-row">
          <label>
            Classes
            <button className="btn-link" onClick={() => setChosen(new Set(classes.map(c => c.key)))}>All</button>
            <button className="btn-link" onClick={() => setChosen(new Set())}>None</button>
          </label>
          <div className="cos-class-checks">
            {classes.map(c => (
              <label key={c.key} className="cos-inline-check">
                <input type="checkbox" checked={chosen.has(c.key)} onChange={() => toggleClass(c.key)} /> {c.key} <span className="field-hint">({c.dancers.length})</span>
              </label>
            ))}
          </div>
        </div>

        <label className="cos-inline-check"><input type="checkbox" checked={testOutlines} onChange={e => setTestOutlines(e.target.checked)} /> Print label outlines (test on plain paper first)</label>

        <button className="btn-primary" disabled={labels.length === 0}
          onClick={() => printHtml(labelSheetDocument(labels, template, { startAt, outline: testOutlines }))}>
          Print {labels.length} label{labels.length === 1 ? '' : 's'} ({sheets} sheet{sheets === 1 ? '' : 's'})
        </button>
        <p className="field-hint">In the print dialog choose <b>Scale: 100% / Actual size</b> and <b>Margins: None</b>, and turn off headers &amp; footers.</p>
      </div>

      <div className="card cos-preview-card">
        <div className="card-header"><h2>Preview</h2><span className="count-pill">{labels.length} labels</span></div>
        <div className="cos-preview-scroll">
          {/* The iframe is rendered at real size (8.5in wide) and scaled down to fit */}
          <div style={{ height: `${sheets * 11.25 * 96 * PREVIEW_SCALE}px` }}>
            <iframe title="Label preview" className="cos-preview" srcDoc={previewDoc}
              style={{ height: `${sheets * 11.25 * 96}px`, transform: `scale(${PREVIEW_SCALE})` }} />
          </div>
        </div>
      </div>
    </div>
  );
}
