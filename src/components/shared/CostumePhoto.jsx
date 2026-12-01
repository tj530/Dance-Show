import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { getPhoto, accessoryPhotoId } from '../../cloud';
import { tightsText } from '../../utils/costumeText';

/** Load a stored photo by id (null while loading or if there isn't one). */
function usePhoto(id, enabled) {
  const [loaded, setLoaded] = useState({ id: null, data: null });
  useEffect(() => {
    let live = true;
    if (enabled && id) getPhoto(id).then(data => live && setLoaded({ id, data })).catch(() => {});
    return () => { live = false; };
  }, [id, enabled]);
  return enabled && loaded.id === id ? loaded.data : null;
}

/**
 * A costume's photo. `costume` is a shared costume doc ({ id, hasPhoto, name, … }).
 * Click opens it full size (with accessories) unless `onClick` is given.
 */
export default function CostumePhoto({ costume, className = '', emptyText = 'No photo', onClick, plain }) {
  const photo = usePhoto(costume?.id, Boolean(costume?.hasPhoto));
  const [open, setOpen] = useState(false);
  if (!costume?.hasPhoto) return <div className={`costume-photo empty ${className}`}><span>{emptyText}</span></div>;
  // plain: just the image (e.g. inside another button), no click-to-enlarge
  if (plain) return <div className={`costume-photo ${className}`}>{photo ? <img src={photo} alt={costume.name} /> : <span className="costume-photo-loading" />}</div>;
  return (
    <>
      <button type="button" className={`costume-photo ${className}`} onClick={onClick || (() => setOpen(true))} title="View full size">
        {photo ? <img src={photo} alt={costume.name} /> : <span className="costume-photo-loading" />}
      </button>
      {open && <PhotoViewer costume={costume} photo={photo} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Full-screen view of a costume photo with its details and accessory photos. */
export function PhotoViewer({ costume, photo, onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // Rendered at the top of the page so nothing on screen can show through it
  return createPortal(
    <div className="photo-viewer" onClick={onClose}>
      <div className="photo-viewer-inner" onClick={e => e.stopPropagation()}>
        <button className="photo-viewer-close" onClick={onClose} aria-label="Close">×</button>
        {photo && <img className="photo-viewer-main" src={photo} alt={costume.name} />}
        <div className="photo-viewer-info">
          <strong>{costume.name}</strong>
          <span className="field-hint">{[costume.routineTitle, costume.vendor, tightsText(costume)].filter(Boolean).join(' · ')}</span>
          {costume.accessories?.length > 0 && (
            <div className="photo-viewer-accs">
              {costume.accessories.map(a => <AccessoryTile key={a.id} costumeId={costume.id} accessory={a} />)}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function AccessoryTile({ costumeId, accessory }) {
  const photo = usePhoto(accessoryPhotoId(costumeId, accessory.id), Boolean(accessory.hasPhoto));
  return (
    <div className="photo-viewer-acc">
      {accessory.hasPhoto ? (photo ? <img src={photo} alt={accessory.name} /> : <span className="costume-photo-loading" />) : <span className="field-hint">No photo</span>}
      <span>{accessory.name}</span>
    </div>
  );
}
