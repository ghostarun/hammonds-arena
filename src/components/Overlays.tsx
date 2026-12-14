import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Flame,
  Palette,
  Play,
  Radio,
  RotateCcw,
  Skull,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { ARENA_LIST } from '../game/arena';
import { BALL_SKINS, loadPartyConfig } from '../game/storage';
import {
  ArenaId,
  BallSkinId,
  GameMode,
  GameSettings,
  HudSnapshot,
  MedalTier,
  PartyConfig,
} from '../game/types';
import { formatTimeMs } from './HUD';

interface OverlaysProps {
  hud: HudSnapshot;
  settings: GameSettings;
  onStartMode: (mode: GameMode) => void;
  onSelectArena: (arenaId: ArenaId) => void;
  onSelectSkin: (skinId: BallSkinId) => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnMenu: () => void;
  onUpdateSettings: (next: GameSettings) => void;
  onConnectParty: (config: PartyConfig) => void;
  onDisconnectParty: () => void;
}

function medalClass(medal: MedalTier): string {
  if (medal === 'TOP 500') return 'TOP500';
  return medal;
}

export const Overlays: React.FC<OverlaysProps> = ({
  hud,
  settings,
  onStartMode,
  onSelectArena,
  onSelectSkin,
  onResume,
  onRestart,
  onReturnMenu,
  onUpdateSettings,
  onConnectParty,
  onDisconnectParty,
}) => {
  const [partyOpen, setPartyOpen] = useState(false);
  const [partyForm, setPartyForm] = useState<PartyConfig>(() => loadPartyConfig());

  if (hud.phase === 'playing') return null;

  // === MAIN MENU (FLOATING OVER LIVE 3D ARENA) ===
  if (hud.phase === 'menu') {
    const isPartyConnected = hud.party.status === 'connected';
    const isPartyConnecting = hud.party.status === 'connecting';

    return (
      <div className="overlay-backdrop">
        <div className="menu-shell">
          <div className="hero-header">
            <div className="hero-brand-row">
              <img
                src="/images/hammonds-arena-192.png"
                alt="Hammond's Arena Emblem"
                className="hero-logo-img"
              />
              <div className="hero-title-group">
                <div className="hero-eyebrow">
                  <Zap size={12} /> 3D WEBGL PHYSICS WRECKING-BALL ARENA · V3
                </div>
                <h1 className="hero-title">HAMMOND&apos;S ARENA</h1>
              </div>
            </div>
            <p className="hero-sub">
              Grapple into blazing Fireball orbits, survive Giant Titan Mech Boss waves with arena
              power-up orbs, trigger Slow-Mo Multi-Boop killcams, or duel friends over LAN / Tailscale.
            </p>
          </div>

          {/* === ARENA & MECH SKIN LOADOUT BAR === */}
          <div className="loadout-grid">
            {/* 3 Selectable 3D Arenas */}
            <div className="loadout-panel hud-glass">
              <div className="loadout-heading">
                <Compass size={14} color="#22D3EE" /> SELECT 3D ARENA
              </div>
              <div className="arena-picker-row">
                {ARENA_LIST.map((arena) => {
                  const selected = settings.arenaId === arena.id;
                  return (
                    <button
                      key={arena.id}
                      type="button"
                      className={`arena-chip ${selected ? 'selected' : ''}`}
                      style={
                        selected
                          ? { borderColor: arena.accentColor, boxShadow: `0 0 18px ${arena.accentColor}38` }
                          : undefined
                      }
                      onClick={() => onSelectArena(arena.id)}
                    >
                      <span className="arena-chip-tag" style={{ color: arena.accentColor }}>
                        {arena.tag}
                      </span>
                      <span className="arena-chip-name">{arena.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4 Selectable 3D Ball Mech Skins */}
            <div className="loadout-panel hud-glass">
              <div className="loadout-heading">
                <Palette size={14} color="#F97316" /> BALL MECH SKIN
              </div>
              <div className="skin-picker-row">
                {BALL_SKINS.map((skin) => {
                  const selected = settings.ballSkin === skin.id;
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      className={`skin-chip ${selected ? 'selected' : ''}`}
                      onClick={() => onSelectSkin(skin.id)}
                      title={skin.tagline}
                    >
                      <span className="skin-swatches">
                        {skin.swatches.map((hex, idx) => (
                          <span key={idx} className="skin-dot" style={{ background: hex }} />
                        ))}
                      </span>
                      <span className="skin-chip-name">{skin.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* === 4 PLAYABLE MODES === */}
          <div className="mode-grid four-col">
            {/* Mode 1: Arena Boop Brawl */}
            <div
              className="mode-card brawl hud-glass"
              role="button"
              tabIndex={0}
              onClick={() => onStartMode('brawl')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onStartMode('brawl');
              }}
            >
              <div className="mode-badge-row">
                <span className="mode-tag orange">COMBAT MODE</span>
                <Flame size={19} color="#F97316" />
              </div>
              <div className="mode-title">ARENA BOOP BRAWL</div>
              <p className="mode-desc">
                Battle smart AI squads across {hud.arenaName}. Ignite Fireball for Slow-Mo Double,
                Triple &amp; Quadra void boops!
              </p>
              <div className="mode-stats-strip">
                <span>
                  BEST: <strong>{hud.brawlRecord.highScore.toLocaleString()}</strong>
                </span>
                <span>
                  WAVE: <strong>{hud.brawlRecord.bestWave}</strong>
                </span>
              </div>
              <button type="button" className="cta-btn orange">
                <Play size={14} /> DROP INTO BRAWL
              </button>
            </div>

            {/* Mode 2: Endless Boss Wave Survival (NEW v3!) */}
            <div
              className="mode-card boss hud-glass"
              role="button"
              tabIndex={0}
              onClick={() => onStartMode('boss-survival')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onStartMode('boss-survival');
              }}
            >
              <div className="mode-badge-row">
                <span className="mode-tag rose">NEW · ENDLESS BOSSES</span>
                <Skull size={19} color="#F43F5E" />
              </div>
              <div className="mode-title">BOSS WAVE SURVIVAL</div>
              <p className="mode-desc">
                Escalating waves with a Giant Titan Mech Boss every 3rd wave, shockwave telegraphs
                &amp; glowing 3D Power-Up Orbs!
              </p>
              <div className="mode-stats-strip">
                <span>
                  WAVE: <strong>{hud.bossSurvivalRecord.bestWave}</strong>
                </span>
                <span>
                  BEST: <strong>{hud.bossSurvivalRecord.highScore.toLocaleString()}</strong>
                </span>
              </div>
              <button type="button" className="cta-btn rose">
                <Play size={14} /> SURVIVE TITAN WAVES
              </button>
            </div>

            {/* Mode 3: Grapple Rollout Time-Trial Gauntlet */}
            <div
              className="mode-card gauntlet hud-glass"
              role="button"
              tabIndex={0}
              onClick={() => onStartMode('gauntlet')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onStartMode('gauntlet');
              }}
            >
              <div className="mode-badge-row">
                <span className="mode-tag emerald">SPEEDRUN + GHOST</span>
                <Timer size={19} color="#34D399" />
              </div>
              <div className="mode-title">ROLLOUT GAUNTLET</div>
              <p className="mode-desc">
                Thread 10 glowing aerial &amp; pillar-swing rings on {hud.arenaName}. Race your 3D
                Personal Best Ghost!
              </p>
              <div className="mode-stats-strip">
                <span>
                  PB:{' '}
                  <strong>
                    {hud.gauntletRecord ? formatTimeMs(hud.gauntletRecord.bestTimeMs) : '--:--.---'}
                  </strong>
                </span>
                <span>
                  MEDAL: <strong>{hud.gauntletRecord?.medal ?? 'NONE'}</strong>
                </span>
              </div>
              <button type="button" className="cta-btn emerald">
                <Play size={14} /> LAUNCH GAUNTLET
              </button>
            </div>

            {/* Mode 4: Rollout Sandbox / Practice Trainer */}
            <div
              className="mode-card sandbox hud-glass"
              role="button"
              tabIndex={0}
              onClick={() => onStartMode('sandbox')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onStartMode('sandbox');
              }}
            >
              <div className="mode-badge-row">
                <span className="mode-tag cyan">ROLLOUT LAB</span>
                <Sparkles size={19} color="#22D3EE" />
              </div>
              <div className="mode-title">SANDBOX TRAINER</div>
              <p className="mode-desc">
                Free-play lab with Zero Grapple CD (<kbd>C</kbd>), Live 3D Trajectory Arc (<kbd>V</kbd>),
                and Dummy Squads (<kbd>T</kbd>)!
              </p>
              <div className="mode-stats-strip">
                <span>
                  CD: <strong>ZERO [C]</strong>
                </span>
                <span>
                  ARC: <strong>LIVE [V]</strong>
                </span>
              </div>
              <button type="button" className="cta-btn cyan">
                <Play size={14} /> ENTER SANDBOX LAB
              </button>
            </div>
          </div>

          {/* === LAN / TAILSCALE MULTIPLAYER PARTY DRAWER (BETA) === */}
          <div className="party-drawer hud-glass">
            <button
              type="button"
              className="party-drawer-header"
              onClick={() => setPartyOpen((v) => !v)}
            >
              <div className="party-header-left">
                <Radio
                  size={15}
                  color={isPartyConnected ? '#34D399' : isPartyConnecting ? '#FACC15' : '#22D3EE'}
                />
                <span className="party-header-title">LAN PARTY (BETA)</span>
                <span className="party-header-sub">
                  Ball-vs-Ball Boop Sync · LAN &amp; Tailscale WebSocket (Up to 8 Players)
                </span>
              </div>
              <div className="party-header-right">
                <span
                  className={`party-status-pill ${
                    isPartyConnected
                      ? 'online'
                      : isPartyConnecting
                        ? 'connecting'
                        : hud.party.status === 'error'
                          ? 'err'
                          : 'offline'
                  }`}
                >
                  {isPartyConnected
                    ? `CONNECTED · ${hud.party.roomCode} (${hud.party.playerCount}/8)`
                    : isPartyConnecting
                      ? 'CONNECTING...'
                      : hud.party.status === 'error'
                        ? 'SERVER UNREACHABLE'
                        : 'OFFLINE (100% SOLO READY)'}
                </span>
                {partyOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </div>
            </button>

            {partyOpen && (
              <div className="party-drawer-body">
                <div className="party-form-grid">
                  <label className="party-field">
                    <span>CALLSIGN</span>
                    <input
                      type="text"
                      maxLength={16}
                      value={partyForm.callsign}
                      onChange={(e) =>
                        setPartyForm((prev) => ({ ...prev, callsign: e.target.value }))
                      }
                      placeholder="WRECKING-1"
                    />
                  </label>
                  <label className="party-field">
                    <span>ROOM CODE</span>
                    <input
                      type="text"
                      maxLength={12}
                      value={partyForm.roomCode}
                      onChange={(e) =>
                        setPartyForm((prev) => ({
                          ...prev,
                          roomCode: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="ARENA1"
                    />
                  </label>
                  <label className="party-field wide">
                    <span>PARTY SERVER URL (LOCAL / LAN / TAILSCALE)</span>
                    <input
                      type="text"
                      value={partyForm.serverUrl}
                      onChange={(e) =>
                        setPartyForm((prev) => ({ ...prev, serverUrl: e.target.value }))
                      }
                      placeholder="ws://127.0.0.1:4176"
                    />
                  </label>
                  <div className="party-field-action">
                    {isPartyConnected || isPartyConnecting ? (
                      <button
                        type="button"
                        className="cta-btn ghost"
                        onClick={onDisconnectParty}
                      >
                        DISCONNECT
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="cta-btn cyan"
                        onClick={() => onConnectParty(partyForm)}
                      >
                        <Users size={14} /> JOIN PARTY
                      </button>
                    )}
                  </div>
                </div>

                {hud.party.error && <div className="party-error-msg">{hud.party.error}</div>}

                {isPartyConnected && (
                  <div className="party-roster-row">
                    <span className="party-roster-label">IN ROOM {hud.party.roomCode}:</span>
                    <span className="party-peer-chip self">{hud.party.callsign} (YOU)</span>
                    {hud.party.peers.map((peer) => (
                      <span key={peer.id} className="party-peer-chip">
                        {peer.callsign}
                      </span>
                    ))}
                    {hud.party.peers.length === 0 && (
                      <span className="party-roster-hint">
                        Waiting for friends — share your LAN/Tailscale IP &amp; room code, then
                        enter any mode!
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="controls-bar hud-glass">
            <div>
              <kbd>WASD</kbd> Roll &amp; Swing
            </div>
            <div>
              <kbd>SPACE</kbd> Jump / Reel
            </div>
            <div>
              <kbd>RMB / E</kbd> Grapple Hook
            </div>
            <div>
              <kbd>Q / CTRL</kbd> Piledriver
            </div>
            <div>
              <kbd>SHIFT</kbd> Shield
            </div>
            <div>
              <kbd>R</kbd> Restart
            </div>
            <button
              type="button"
              className="icon-pill-btn"
              onClick={() => onUpdateSettings({ ...settings, muted: !settings.muted })}
            >
              {settings.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              {settings.muted ? 'MUTED' : 'SFX ON'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // === PAUSE & SETTINGS DRAWER ===
  if (hud.phase === 'paused') {
    return (
      <div className="overlay-backdrop">
        <div className="modal-card hud-glass">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <SlidersHorizontal size={22} color="#22D3EE" />
            <h2 className="modal-title" style={{ color: '#22D3EE' }}>
              PAUSED
            </h2>
          </div>

          {/* Quick Skin Switcher */}
          <div className="setting-row">
            <div className="setting-label">
              <span>Ball Mech Skin</span>
              <span>{BALL_SKINS.find((s) => s.id === settings.ballSkin)?.name}</span>
            </div>
            <div className="pause-chip-grid">
              {BALL_SKINS.map((skin) => (
                <button
                  key={skin.id}
                  type="button"
                  className={`toggle-btn ${settings.ballSkin === skin.id ? 'on' : ''}`}
                  onClick={() => onSelectSkin(skin.id)}
                >
                  {skin.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Arena Switcher */}
          <div className="setting-row">
            <div className="setting-label">
              <span>Active Arena</span>
              <span>{hud.arenaName}</span>
            </div>
            <div className="toggle-grid">
              {ARENA_LIST.map((arena) => (
                <button
                  key={arena.id}
                  type="button"
                  className={`toggle-btn ${settings.arenaId === arena.id ? 'on' : ''}`}
                  onClick={() => onSelectArena(arena.id)}
                >
                  {arena.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          <div className="setting-row">
            <div className="setting-label">
              <span>Mouse Sensitivity</span>
              <span>{settings.sensitivity.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.3}
              max={2.5}
              step={0.05}
              value={settings.sensitivity}
              onChange={(e) =>
                onUpdateSettings({ ...settings, sensitivity: parseFloat(e.target.value) })
              }
            />
          </div>

          <div className="setting-row">
            <div className="setting-label">
              <span>Master SFX Volume</span>
              <span>{settings.muted ? 'MUTED' : `${Math.round(settings.volume * 100)}%`}</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.volume}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  volume: parseFloat(e.target.value),
                  muted: false,
                })
              }
            />
          </div>

          <div className="toggle-grid two-by-two">
            <button
              type="button"
              className={`toggle-btn ${!settings.muted ? 'on' : ''}`}
              onClick={() => onUpdateSettings({ ...settings, muted: !settings.muted })}
            >
              {settings.muted ? 'SFX: MUTED' : 'SFX: ON'}
            </button>
            <button
              type="button"
              className={`toggle-btn ${settings.showFps ? 'on' : ''}`}
              onClick={() => onUpdateSettings({ ...settings, showFps: !settings.showFps })}
            >
              FPS: {settings.showFps ? 'SHOW' : 'HIDE'}
            </button>
            <button
              type="button"
              className={`toggle-btn ${settings.invertY ? 'on' : ''}`}
              onClick={() => onUpdateSettings({ ...settings, invertY: !settings.invertY })}
            >
              INVERT Y: {settings.invertY ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              className={`toggle-btn ${settings.slowMoKillcam ? 'on' : ''}`}
              onClick={() =>
                onUpdateSettings({ ...settings, slowMoKillcam: !settings.slowMoKillcam })
              }
            >
              SLOW-MO CAM: {settings.slowMoKillcam ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="action-row">
            <button type="button" className="cta-btn cyan" onClick={onResume}>
              <Play size={16} /> RESUME
            </button>
            <button type="button" className="cta-btn orange" onClick={onRestart}>
              <RotateCcw size={16} /> RESTART (R)
            </button>
          </div>

          <button type="button" className="cta-btn ghost" onClick={onReturnMenu}>
            SWITCH MODE / MAIN MENU
          </button>
        </div>
      </div>
    );
  }

  // === BRAWL / BOSS SURVIVAL GAME OVER SUMMARY ===
  if (hud.phase === 'gameover') {
    const isBossMode = hud.mode === 'boss-survival';
    const bestScore = isBossMode ? hud.bossSurvivalRecord.highScore : hud.brawlRecord.highScore;
    const bestWave = isBossMode ? hud.bossSurvivalRecord.bestWave : hud.brawlRecord.bestWave;
    return (
      <div className="overlay-backdrop">
        <div className="modal-card hud-glass">
          <h2 className="modal-title" style={{ color: isBossMode ? '#F43F5E' : '#F97316' }}>
            {isBossMode ? 'SURVIVAL RUN ENDED' : 'MECH DESTROYED'}
          </h2>
          <div className="summary-grid">
            <div className="summary-box">
              <div className="stat-label">FINAL SCORE</div>
              <div className="stat-val cyan">{hud.score.toLocaleString()}</div>
            </div>
            <div className="summary-box">
              <div className="stat-label">VOID BOOPS</div>
              <div className="stat-val orange">{hud.boops}</div>
            </div>
            <div className="summary-box">
              <div className="stat-label">WAVE REACHED</div>
              <div className="stat-val emerald">{hud.wave}</div>
            </div>
          </div>

          <div style={{ textAlign: 'center', fontSize: 13, color: '#94a3b8' }}>
            Arena: <strong style={{ color: '#f1f5f9' }}>{hud.arenaName}</strong> • Eliminations:{' '}
            <strong style={{ color: '#f1f5f9' }}>{hud.kills}</strong> • PB:{' '}
            <strong style={{ color: '#22D3EE' }}>{bestScore.toLocaleString()}</strong> (Wave{' '}
            <strong style={{ color: '#34D399' }}>{bestWave}</strong>)
          </div>

          <div className="action-row">
            <button
              type="button"
              className={`cta-btn ${isBossMode ? 'rose' : 'orange'}`}
              onClick={onRestart}
            >
              <RotateCcw size={16} /> PLAY AGAIN (R)
            </button>
            <button type="button" className="cta-btn ghost" onClick={onReturnMenu}>
              MAIN MENU
            </button>
          </div>
        </div>
      </div>
    );
  }

  // === GAUNTLET VICTORY / MEDAL & SPLIT SCREEN ===
  return (
    <div className="overlay-backdrop">
      <div className="modal-card hud-glass">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <Trophy size={26} color="#FACC15" />
          <h2 className="modal-title" style={{ color: '#34D399' }}>
            GAUNTLET COMPLETE!
          </h2>
        </div>

        <div className={`medal-pill ${medalClass(hud.gauntletMedal)}`}>
          {hud.gauntletMedal === 'NONE' ? 'FINISHED' : `${hud.gauntletMedal} MEDAL`}
          {hud.gauntletNewPb ? ' • NEW PERSONAL BEST!' : ''}
        </div>

        <div style={{ textAlign: 'center' }}>
          <div className="stat-label">{hud.arenaName} · FINAL TIME</div>
          <div className="stat-val cyan" style={{ fontSize: 38 }}>
            {formatTimeMs(hud.gauntletTimeMs)}
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
            GOLD ≤ 48s • TOP 500 ≤ 34s • CHAMPION ≤ 24s
          </div>
        </div>

        {hud.gauntletSplitsMs.length > 0 && (
          <div className="splits-list">
            {hud.gauntletSplitsMs.map((ms, idx) => (
              <div key={idx} className="split-item">
                <span style={{ color: '#94a3b8' }}>RING {idx + 1}</span>
                <span style={{ color: '#22D3EE' }}>{formatTimeMs(ms)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="action-row">
          <button type="button" className="cta-btn emerald" onClick={onRestart}>
            <RotateCcw size={16} /> RACE GHOST AGAIN (R)
          </button>
          <button type="button" className="cta-btn ghost" onClick={onReturnMenu}>
            MAIN MENU
          </button>
        </div>
      </div>
    </div>
  );
};
