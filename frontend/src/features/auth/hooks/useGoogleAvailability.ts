import { useEffect, useState } from 'react';
import { getAuthOptions } from '../api/auth';

export function useGoogleAvailability() {
  const [availability, setAvailability] = useState<
    'loading' | 'available' | 'disabled' | 'error'
  >('loading');
  useEffect(() => {
    let active = true;
    getAuthOptions()
      .then((options) => {
        if (active) setAvailability(options.google ? 'available' : 'disabled');
      })
      .catch(() => {
        if (active) setAvailability('error');
      });
    return () => {
      active = false;
    };
  }, []);
  return availability;
}
