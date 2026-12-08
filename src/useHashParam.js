import { useEffect, useState } from 'react';
import { hashParam, replaceHashParams } from './utils/routes';

/** A "?name=value" from the address bar that stays in sync as it changes. */
export default function useHashParam(name) {
  const [value, setValue] = useState(() => hashParam(name));
  useEffect(() => {
    const onHash = () => setValue(hashParam(name));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [name]);
  const set = v => { replaceHashParams({ [name]: v }); setValue(v || null); };
  return [value, set];
}
