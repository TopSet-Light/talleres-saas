import { useState } from 'react';

/**
 * Texto de un buscador que se guarda en la URL (`?q=`). La URL se actualiza de forma asíncrona:
 * si el campo mostrara directamente su valor, al tipear rápido una actualización atrasada pisaría
 * las letras siguientes. El campo conserva lo tipeado y solo adopta un valor nuevo de la URL que
 * no salió de él, por ejemplo al navegar a la misma pantalla sin búsqueda.
 */
export function useSearchDraft(value: string, commit: (text: string) => void) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  const [sent, setSent] = useState<readonly string[]>([]);
  if (value !== seen) {
    setSeen(value);
    if (value === draft) setSent([]);
    else if (!sent.includes(value)) {
      setDraft(value);
      setSent([]);
    }
  }
  return {
    value: draft,
    onChange(text: string) {
      setDraft(text);
      setSent((previous) => [...previous, text]);
      commit(text);
    },
  };
}
