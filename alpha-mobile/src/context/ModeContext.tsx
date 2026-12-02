import React, { createContext, useContext, useEffect, useState } from 'react';
import modeStore, { AppMode } from '../store/mode';

interface ModeContextValue {
  mode: AppMode;
  setMode: (mode: AppMode) => Promise<void>;
  isCrypto: boolean;
  isStock: boolean;
}

const ModeContext = createContext<ModeContextValue>({
  mode: 'stock',
  setMode: async () => {},
  isCrypto: false,
  isStock: true,
});

export function ModeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<AppMode>('stock');

  useEffect(() => {
    modeStore.getMode().then(setModeState);
  }, []);

  async function setMode(m: AppMode) {
    await modeStore.setMode(m);
    setModeState(m);
  }

  return (
    <ModeContext.Provider
      value={{
        mode,
        setMode,
        isCrypto: mode === 'crypto',
        isStock: mode === 'stock',
      }}
    >
      {children}
    </ModeContext.Provider>
  );
}

export function useMode() {
  return useContext(ModeContext);
}

export default ModeContext;
