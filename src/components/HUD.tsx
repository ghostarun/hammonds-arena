import React from 'react';
import {
  Anchor,
  ArrowDownCircle,
  Crosshair,
  Flame,
  Pause,
  Radio,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { GameSettings, HudSnapshot } from '../game/types';

export function formatTimeMs(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const mins = Math.floor(clamped / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const millis = clamped % 1000;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

interface HUDProps {
  hud: HudSnapshot;
  settings: GameSettings;
  onToggleMute: () => void;
  onPause: () => void;
  onRestart: () => void;
  onToggleSandboxZeroCd: () => void;
  onToggleSandboxTrajectory: () => void;
  onSpawnSandboxDummies: () => void;
  onClearSandboxDummies: () => void;
}

export const HUD: React.FC<HUDProps> = ({
  hud,
  settings,
  onToggleMute,
  onPause,
  onRestart,
  onToggleSandboxZeroCd,
  onToggleSandboxTrajectory,
  onSpawnSandboxDummies,
  onClearSandboxDummies,
}) => {
  if (hud.phase !== 'playing') return null;

  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const shieldPct = Math.max(0, Math.min(100, (hud.shield / hud.maxHp) * 100));
  const shieldPreviewGain = 100 + hud.nearbyEnemies * 100;
  const grappleReady = hud.grappleCooldown <= 0;
  const isCombatMode = hud.mode === 'brawl' || hud.mode === 'boss-survival';

  return (
    <>
      {/* Reactive Screen Vignettes */}
      <div
        className="vignette-fireball"
        style={{ opacity: hud.fireball ? 1 : 0 }}
      />
      <div
        className="vignette-damage"
        style={{ opacity: hud.damageFlash }}
      />
      {hud.slowMo.active && (
        <div
          className="vignette-slowmo"
          style={{
            opacity: hud.slowMo.intensity,
            boxShadow: `inset 0 0 130px ${hud.slowMo.accent}55`,
          }}
        />
      )}

      <div className="hud-layer">
        {/* === DYNAMIC 3D-PROJECTED GRAPPLE TARGET RETICLE === */}
        {!hud.grappleActive && hud.grapplePreviewValid && hud.grapplePreviewScreen.visible && (
          <div
            className={`grapple-target-diamond ${grappleReady ? 'ready' : 'cooling'}`}
            style={{
              left: `${hud.grapplePreviewScreen.x}%`,
              top: `${hud.grapplePreviewScreen.y}%`,
            }}
          >
            <div className="diamond-outer" />
            <div className="diamond-inner" />
            <div className="diamond-label">
              {grappleReady
                ? `GRAPPLE READY · ${hud.grapplePreviewDist.toFixed(1)}m`
                : `RECHARGING · ${hud.grappleCooldown.toFixed(1)}s`}
            </div>
          </div>
        )}

        {/* === CENTER RETICLE & HITMARKER === */}
        <div className="reticle-wrap">
          <div
            className={`reticle-ring ${
              hud.grappleActive
                ? 'active'
                : hud.grapplePreviewValid && grappleReady
                  ? 'locked'
                  : ''
            }`}
          />
          <div className="reticle-dot" />
          {hud.hitmarkerTimer > 0 && <div className="hitmarker" />}
          {hud.grappleActive && (
            <div className="reticle-tag" style={{ color: '#F97316' }}>
              TETHERED
            </div>
          )}
        </div>

        {!hud.pointerLocked && (
          <div className="lock-banner">CLICK ARENA TO LOCK MOUSE AIM • RMB / E TO GRAPPLE</div>
        )}

        {/* === TOP LEFT: SANDBOX TRAINER TOOLBAR === */}
        {hud.mode === 'sandbox' && (
          <div className="sandbox-toolbar hud-glass">
            <div className="sandbox-toolbar-title">
              <Sparkles size={13} color="#22D3EE" /> SANDBOX TRAINER
            </div>
            <button
              type="button"
              className={`sandbox-btn ${hud.sandbox.zeroGrappleCooldown ? 'active' : ''}`}
              onClick={onToggleSandboxZeroCd}
            >
              <Zap size={13} />
              <span>ZERO GRAPPLE CD: {hud.sandbox.zeroGrappleCooldown ? 'ON' : 'OFF'}</span>
              <kbd>C</kbd>
            </button>
            <button
              type="button"
              className={`sandbox-btn ${hud.sandbox.showTrajectoryArc ? 'active' : ''}`}
              onClick={onToggleSandboxTrajectory}
            >
              <Crosshair size={13} />
              <span>TRAJECTORY ARC: {hud.sandbox.showTrajectoryArc ? 'ON' : 'OFF'}</span>
              <kbd>V</kbd>
            </button>
            <button
              type="button"
              className="sandbox-btn accent"
              onClick={onSpawnSandboxDummies}
            >
              <Users size={13} />
              <span>SPAWN DUMMY SQUAD</span>
              <kbd>T</kbd>
            </button>
            {hud.sandbox.dummyCount > 0 && (
              <button
                type="button"
                className="sandbox-btn subtle"
                onClick={onClearSandboxDummies}
              >
                <Trash2 size={13} />
                <span>CLEAR DUMMIES ({hud.sandbox.dummyCount})</span>
              </button>
            )}
          </div>
        )}

        {/* === TOP CENTER MODE HEADER === */}
        <div className="hud-top-center hud-glass">
          {isCombatMode ? (
            <>
              <div className="stat-block">
                <span className="stat-label">
                  {hud.mode === 'boss-survival' ? 'SURVIVAL WAVE' : 'WAVE'}
                </span>
                <span className={`stat-val ${hud.mode === 'boss-survival' && hud.wave % 3 === 0 ? 'orange' : 'cyan'}`}>
                  {hud.wave}
                </span>
              </div>
              <div className="stat-divider" />
              <div className="stat-block">
                <span className="stat-label">SCORE</span>
                <span className="stat-val">{hud.score.toLocaleString()}</span>
              </div>
              <div className="stat-divider" />
              <div className="stat-block">
                <span className="stat-label">BOOPS</span>
                <span className="stat-val orange">{hud.boops}</span>
              </div>
              <div className="stat-divider" />
              <div className="stat-block">
                <span className="stat-label">HOSTILES</span>
                <span className="stat-val emerald">{hud.enemiesAlive}</span>
              </div>
              {hud.mode === 'boss-survival' && (
                <>
                  <div className="stat-divider" />
                  <div className="stat-block">
                    <span className="stat-label">ORBS</span>
                    <span className="stat-val" style={{ color: '#FACC15' }}>
                      {hud.activePowerUpsCount}
                    </span>
                  </div>
                </>
              )}
              <div className="stat-divider" />
              <div className="stat-block">
                <span className="stat-label">LIVES</span>
                <div className="lives-row">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className={`life-pip ${i >= hud.lives ? 'lost' : ''}`} />
                  ))}
                </div>
              </div>
            </>
          ) : hud.mode === 'sandbox' ? (
            <>
              <div className="stat-block" style={{ minWidth: 140 }}>
                <span className="stat-label">ARENA</span>
                <span className="stat-val cyan" style={{ fontSize: 15 }}>
                  {hud.arenaName}
                </span>
              </div>
              <div className="stat-divider" />
              <div className="stat-block">
                <span className="stat-label">BOOPS</span>
                <span className="stat-val orange">{hud.boops}</span>
              </div>
              <div className="stat-divider" />
              <div className="stat-block">
                <span className="stat-label">DUMMIES</span>
                <span className="stat-val emerald">{hud.sandbox.dummyCount}</span>
              </div>
              <div className="stat-divider" />
              <div className="stat-block">
                <span className="stat-label">GRAPPLE CD</span>
                <span className={`stat-val ${hud.sandbox.zeroGrappleCooldown ? 'emerald' : 'cyan'}`} style={{ fontSize: 15 }}>
                  {hud.sandbox.zeroGrappleCooldown ? 'ZERO' : 'STD'}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="stat-block" style={{ minWidth: 136 }}>
                <span className="stat-label">SPLIT TIMER</span>
                <span className="stat-val cyan">{formatTimeMs(hud.gauntletTimeMs)}</span>
              </div>
              <div className="stat-divider" />
              <div className="stat-block">
                <span className="stat-label">RINGS</span>
                <span className="stat-val orange">
                  {hud.gauntletRingIndex}/{hud.gauntletTotalRings}
                </span>
              </div>
              {hud.gauntletLastDeltaMs !== null && (
                <>
                  <div className="stat-divider" />
                  <div className="stat-block">
                    <span className="stat-label">VS GHOST</span>
                    <span
                      className={`stat-val ${
                        hud.gauntletLastDeltaMs <= 0 ? 'emerald' : 'orange'
                      }`}
                    >
                      {hud.gauntletLastDeltaMs <= 0 ? '-' : '+'}
                      {(Math.abs(hud.gauntletLastDeltaMs) / 1000).toFixed(2)}s
                    </span>
                  </div>
                </>
              )}
              {hud.gauntletBestMs !== null && (
                <>
                  <div className="stat-divider" />
                  <div className="stat-block" style={{ minWidth: 110 }}>
                    <span className="stat-label">PB GHOST</span>
                    <span className="stat-val emerald" style={{ fontSize: 16 }}>
                      {formatTimeMs(hud.gauntletBestMs)}
                    </span>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* === OVERHEAD GIANT ARMORED TITAN MECH BOSS HP BAR === */}
        {hud.activeBoss && (
          <div className={`boss-hud-bar hud-glass ${hud.activeBoss.telegraphing ? 'telegraphing' : ''}`}>
            <div className="boss-hud-header">
              <span className="boss-hud-name">
                <Skull size={15} color="#F43F5E" />
                {hud.activeBoss.name} · WAVE {hud.activeBoss.wave}
              </span>
              <span className="boss-hud-hp">
                {hud.activeBoss.hp.toLocaleString()} / {hud.activeBoss.maxHp.toLocaleString()} HP
              </span>
            </div>
            <div className="boss-hp-track">
              <div
                className="boss-hp-fill"
                style={{
                  width: `${Math.max(2, Math.min(100, (hud.activeBoss.hp / hud.activeBoss.maxHp) * 100))}%`,
                }}
              />
            </div>
            {hud.activeBoss.telegraphing && (
              <div className="boss-telegraph-alert">
                SHOCKWAVE TELEGRAPH — JUMP OR GRAPPLE HIGH!
              </div>
            )}
          </div>
        )}

        {/* === DRAMATIC SLOW-MO MULTI-BOOP / BOSS-KNOCKOFF ESPORTS BANNER === */}
        {hud.slowMo.active && (
          <div
            className="slowmo-banner-wrap"
            style={{
              opacity: Math.max(0.25, hud.slowMo.intensity),
              borderColor: hud.slowMo.accent,
            }}
          >
            <div className="slowmo-kicker" style={{ color: hud.slowMo.accent }}>
              SLOW-MO KILLCAM · 0.35×
            </div>
            <div
              className="slowmo-title"
              style={{
                color: hud.slowMo.accent,
                textShadow: `0 0 28px ${hud.slowMo.accent}cc, 0 4px 12px rgba(0,0,0,0.9)`,
              }}
            >
              {hud.slowMo.banner}
            </div>
            <div className="slowmo-sub">{hud.slowMo.subtext}</div>
          </div>
        )}

        {/* === CENTER CALLOUTS & COMBO === */}
        <div className="callout-stack" style={{ top: hud.activeBoss ? 156 : 96 }}>
          {hud.comboCount >= 2 && hud.comboTimer > 0 && (
            <div className="combo-banner">
              {hud.comboLabel} ({hud.comboCount}x)
            </div>
          )}
          {hud.overdriveTimer > 0 && (
            <div className="callout-pill" style={{ color: '#FACC15', borderColor: '#FACC15' }}>
              OVERDRIVE SPEED · {hud.overdriveTimer.toFixed(1)}s
            </div>
          )}
          {hud.calloutTimer > 0 && hud.calloutText && (
            <div className="callout-pill" style={{ color: hud.calloutColor, borderColor: hud.calloutColor }}>
              {hud.calloutText}
            </div>
          )}
        </div>

        {/* === TOP RIGHT: PARTY BADGE + FPS + QUICK BUTTONS + KILLFEED === */}
        <div className="hud-top-right">
          <div className="top-right-pills">
            {hud.party.status === 'connected' && (
              <div className="party-live-badge hud-glass">
                <Radio size={12} color="#34D399" />
                <span>
                  {hud.party.roomCode} · {hud.party.playerCount}/8
                </span>
              </div>
            )}
            {settings.showFps && <div className="fps-badge hud-glass">{hud.fps} FPS</div>}
            <button
              type="button"
              className="icon-pill-btn"
              onClick={onRestart}
              title="Restart Run (R)"
            >
              <RotateCcw size={14} /> R
            </button>
            <button
              type="button"
              className="icon-pill-btn"
              onClick={onToggleMute}
              title="Mute / Unmute"
            >
              {settings.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
            <button
              type="button"
              className="icon-pill-btn"
              onClick={onPause}
              title="Pause / Settings (P / Esc)"
            >
              <Pause size={14} />
            </button>
          </div>

          {(isCombatMode || hud.mode === 'sandbox' || hud.party.status === 'connected') &&
            hud.killfeed.length > 0 && (
            <div className="killfeed">
              {hud.killfeed.map((entry) => (
                <div
                  key={entry.id}
                  className={`killfeed-row ${entry.via === 'VOID' ? 'env' : ''}`}
                >
                  <span style={{ color: '#22D3EE' }}>{entry.killer}</span>
                  <span style={{ color: entry.via === 'VOID' ? '#F97316' : '#94a3b8' }}>
                    {entry.verb}
                  </span>
                  <span style={{ color: '#f8fafc' }}>{entry.victim}</span>
                  {entry.via === 'VOID' && (
                    <span style={{ color: '#F97316' }}>→ VOID</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* === BOTTOM LEFT: CONTROLS STRIP === */}
        <div className="hud-controls-mini hud-glass">
          <div>
            <kbd>WASD</kbd> Roll &nbsp; <kbd>SPACE</kbd> Jump / Reel
          </div>
          <div>
            <kbd>RMB / E</kbd> Grapple Swing &nbsp; <kbd>Q / CTRL</kbd> Piledriver
          </div>
          <div>
            {hud.mode === 'sandbox' ? (
              <>
                <kbd>C</kbd> Zero CD &nbsp; <kbd>V</kbd> Arc &nbsp; <kbd>T</kbd> Spawn Squad
              </>
            ) : (
              <>
                <kbd>SHIFT</kbd> Adaptive Shield &nbsp; <kbd>R</kbd> Restart &nbsp; <kbd>P</kbd> Pause
              </>
            )}
          </div>
        </div>

        {/* === BOTTOM CENTER: SPEEDOMETER + FIREBALL + HP/SHIELD === */}
        <div className="hud-bottom-center hud-glass">
          <div className="speed-row">
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
              <span className={`speed-num ${hud.fireball ? 'fireball' : ''}`}>
                {hud.speed.toFixed(1)}
              </span>
              <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 700 }}>M/S</span>
            </div>
            <div
              className={`fireball-status ${hud.fireball ? 'lit' : ''}`}
              style={{ display: 'flex', alignItems: 'center', gap: 5 }}
            >
              <Flame size={14} color={hud.fireball ? '#FACC15' : '#64748b'} />
              {hud.fireball ? 'FIREBALL ACTIVE — RAM TO BOOP!' : 'BUILD SPEED TO IGNITE'}
            </div>
          </div>

          <div className="meter-track">
            <div
              className={`meter-fill ${hud.fireball ? 'fireball' : 'speed'}`}
              style={{ width: `${Math.round(hud.fireball ? 100 : hud.fireballRatio * 100)}%` }}
            />
          </div>

          {isCombatMode && (
            <>
              <div className="hp-header">
                <span style={{ color: '#22D3EE' }}>
                  HULL {hud.hp}/{hud.maxHp}
                </span>
                {hud.shield > 0 ? (
                  <span style={{ color: '#34D399' }}>
                    +{hud.shield} SHIELD ({hud.shieldDuration.toFixed(1)}s)
                  </span>
                ) : (
                  <span style={{ color: '#64748b' }}>SHIELD READY: +{shieldPreviewGain}</span>
                )}
              </div>
              <div className="hp-track">
                <div className="hp-bar" style={{ width: `${hpPct * 0.65}%` }} />
                {hud.shield > 0 && (
                  <div className="shield-bar" style={{ width: `${Math.min(35, shieldPct * 0.35)}%` }} />
                )}
              </div>
            </>
          )}
        </div>

        {/* === BOTTOM RIGHT: ABILITY COOLDOWN DECK === */}
        <div className="hud-abilities">
          {/* Grapple Hook */}
          <div
            className={`ability-card hud-glass ${
              hud.grappleActive
                ? 'active'
                : hud.grappleCooldown > 0
                  ? 'cooling'
                  : 'ready'
            }`}
          >
            <Anchor size={24} color={hud.grappleActive ? '#F97316' : '#22D3EE'} />
            <span className="ability-name">GRAPPLE</span>
            <span className="ability-key">RMB / E</span>
            {hud.mode === 'sandbox' && hud.sandbox.zeroGrappleCooldown && (
              <span className="ability-badge">0s</span>
            )}
            {hud.grappleCooldown > 0 && !hud.grappleActive && (
              <div className="ability-cd-overlay">{hud.grappleCooldown.toFixed(1)}</div>
            )}
          </div>

          {/* Piledriver Slam */}
          <div
            className={`ability-card hud-glass ${
              hud.piledriverPhase !== 'idle'
                ? 'active'
                : hud.piledriverCooldown > 0
                  ? 'cooling'
                  : hud.piledriverCanUse
                    ? 'orange-ready'
                    : ''
            }`}
          >
            <ArrowDownCircle
              size={24}
              color={hud.piledriverCanUse || hud.piledriverPhase !== 'idle' ? '#F97316' : '#64748b'}
            />
            <span className="ability-name">SLAM</span>
            <span className="ability-key">Q / CTRL</span>
            {hud.piledriverCanUse && hud.piledriverCooldown <= 0 && (
              <span
                className="ability-badge"
                style={{
                  background: 'rgba(249,115,22,0.2)',
                  color: '#F97316',
                  borderColor: 'rgba(249,115,22,0.6)',
                }}
              >
                AIR
              </span>
            )}
            {hud.piledriverCooldown > 0 && (
              <div className="ability-cd-overlay">{hud.piledriverCooldown.toFixed(1)}</div>
            )}
          </div>

          {/* Adaptive Shield */}
          <div
            className={`ability-card hud-glass ${
              hud.shield > 0
                ? 'emerald-ready'
                : hud.shieldCooldown > 0
                  ? 'cooling'
                  : 'ready'
            }`}
          >
            <Shield size={24} color={hud.shield > 0 ? '#34D399' : '#22D3EE'} />
            <span className="ability-name">SHIELD</span>
            <span className="ability-key">SHIFT</span>
            {(isCombatMode || hud.mode === 'sandbox' || hud.party.status === 'connected') &&
              hud.shieldCooldown <= 0 && (
                <span className="ability-badge">+{shieldPreviewGain}</span>
              )}
            {hud.shieldCooldown > 0 && (
              <div className="ability-cd-overlay">{hud.shieldCooldown.toFixed(1)}</div>
            )}
          </div>
        </div>
      </div>
    </>
  );
};
