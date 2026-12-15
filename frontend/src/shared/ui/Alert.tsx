import MuiAlert from '@mui/material/Alert';
import Snackbar from '@mui/material/Snackbar';
import useMediaQuery from '@mui/material/useMediaQuery';
import {
  Children,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';

const SuccessContext = createContext<(message: string) => void>(() => {});
export function useSuccessNotice() {
  return useContext(SuccessContext);
}

const ActiveNotice = createContext<string | null>(null);
const ShowNotice = createContext<((id: string) => void) | null>(null);

// Solo el último aviso flota. Cada pantalla conserva sus acciones y errores en contexto.
export function NoticeProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const [active, show] = useState('');
  const [success, setSuccess] = useState({ message: '', sequence: 0 });
  const notify = useCallback(
    (message: string) =>
      setSuccess((previous) => ({ message, sequence: previous.sequence + 1 })),
    [],
  );
  return (
    <SuccessContext.Provider value={notify}>
      <ShowNotice.Provider value={show}>
        <ActiveNotice.Provider value={active}>
          {success.message && (
            <Alert key={success.sequence} tone="success">
              {success.message}
            </Alert>
          )}
          {children}
        </ActiveNotice.Provider>
      </ShowNotice.Provider>
    </SuccessContext.Provider>
  );
}

type Props = Readonly<{
  tone: 'error' | 'success' | 'info';
  children: ReactNode;
  persistent?: boolean;
}>;

export function Alert(props: Props) {
  if (props.tone === 'info')
    return (
      <div role="status" className="alert alert-info">
        {props.children}
      </div>
    );
  // Las interpolaciones de JSX también pueden cambiar sin desmontar el aviso.
  const parts = Children.toArray(props.children);
  const message = parts.filter((part) => !isValidElement(part)).join('');
  return (
    <Notice
      key={props.tone + message}
      tone={props.tone}
      persistent={props.persistent ?? parts.some(isValidElement)}
    >
      {props.children}
    </Notice>
  );
}

function Notice({
  tone,
  children,
  persistent,
}: Readonly<{
  tone: 'success' | 'error';
  children: ReactNode;
  persistent: boolean;
}>) {
  const id = useId();
  const desktop = useMediaQuery('(min-width: 900px)');
  const active = useContext(ActiveNotice);
  const show = useContext(ShowNotice);
  const [closed, setClosed] = useState(false);
  useLayoutEffect(() => {
    show?.(id);
  }, [id, show]);
  const role = tone === 'error' ? 'alert' : 'status';
  if (closed || (active !== null && active !== id)) {
    return persistent || (!closed && tone === 'error') ? (
      <div role={role} className={`alert alert-${tone}`}>
        {children}
      </div>
    ) : null;
  }
  return (
    <Snackbar
      open
      className="workspace-notice"
      anchorOrigin={
        desktop
          ? { vertical: 'bottom', horizontal: 'left' }
          : { vertical: 'top', horizontal: 'center' }
      }
      autoHideDuration={tone === 'error' ? 8000 : 5000}
      onClose={(_, reason) => {
        if (reason !== 'clickaway') setClosed(true);
      }}
    >
      <MuiAlert
        severity={tone}
        role={role}
        closeText="Cerrar aviso"
        onClose={() => setClosed(true)}
      >
        {children}
      </MuiAlert>
    </Snackbar>
  );
}
