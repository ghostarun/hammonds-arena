import React, { useCallback, useEffect, useRef, useState } from 'react';
import { HUD } from './components/HUD';
import { Overlays } from './components/Overlays';
import { HammondsArenaEngine } from './game/engine';
import { loadSettings, saveSettings } from './game/storage';
import {
  ArenaId,
  BallSkinId,
  GameMode,
  GameSettings,
  HudSnapshot,
  PartyConfig,
} from './game/types';

export const App: React.FC = () => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HammondsArenaEngine | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [hud, setHud] = useState<HudSnapshot | null>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    const engine = new HammondsArenaEngine(hostRef.current, settings, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUpdateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.updateSettings(next);
  }, []);

  const handleSelectArena = useCallback((arenaId: ArenaId) => {
    setSettings((prev) => {
      const next = { ...prev, arenaId };
      saveSettings(next);
      engineRef.current?.setArena(arenaId);
      return next;
    });
  }, []);

  const handleSelectSkin = useCallback((ballSkin: BallSkinId) => {
    setSettings((prev) => {
      const next = { ...prev, ballSkin };
      saveSettings(next);
      engineRef.current?.setBallSkin(ballSkin);
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, muted: !prev.muted };
      saveSettings(next);
      engineRef.current?.updateSettings(next);
      return next;
    });
  }, []);

  const handleStartMode = useCallback((mode: GameMode) => {
    engineRef.current?.startMode(mode);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeGame();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pauseGame();
  }, []);

  const handleRestart = useCallback(() => {
    engineRef.current?.restartRun();
  }, []);

  const handleReturnMenu = useCallback(() => {
    engineRef.current?.returnToMenu();
  }, []);

  const handleToggleSandboxZeroCd = useCallback(() => {
    engineRef.current?.toggleSandboxZeroCooldown();
  }, []);

  const handleToggleSandboxTrajectory = useCallback(() => {
    engineRef.current?.toggleSandboxTrajectory();
  }, []);

  const handleSpawnSandboxDummies = useCallback(() => {
    engineRef.current?.spawnSandboxDummies();
  }, []);

  const handleClearSandboxDummies = useCallback(() => {
    engineRef.current?.clearSandboxDummies();
  }, []);

  const handleConnectParty = useCallback((config: PartyConfig) => {
    engineRef.current?.connectParty(config);
  }, []);

  const handleDisconnectParty = useCallback(() => {
    engineRef.current?.disconnectParty();
  }, []);

  return (
    <main className="arena-root">
      <div ref={hostRef} className="arena-canvas-host" />
      {hud && (
        <>
          <HUD
            hud={hud}
            settings={settings}
            onToggleMute={handleToggleMute}
            onPause={handlePause}
            onRestart={handleRestart}
            onToggleSandboxZeroCd={handleToggleSandboxZeroCd}
            onToggleSandboxTrajectory={handleToggleSandboxTrajectory}
            onSpawnSandboxDummies={handleSpawnSandboxDummies}
            onClearSandboxDummies={handleClearSandboxDummies}
          />
          <Overlays
            hud={hud}
            settings={settings}
            onStartMode={handleStartMode}
            onSelectArena={handleSelectArena}
            onSelectSkin={handleSelectSkin}
            onResume={handleResume}
            onRestart={handleRestart}
            onReturnMenu={handleReturnMenu}
            onUpdateSettings={handleUpdateSettings}
            onConnectParty={handleConnectParty}
            onDisconnectParty={handleDisconnectParty}
          />
        </>
      )}
    </main>
  );
};

export default App;
