import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PLAYERS_PER_ROOM = 8;
const DEFAULT_MAX_ROOMS = 64;
const DEFAULT_MAX_CLIENTS = 256;
const MAX_PAYLOAD_BYTES = 64 * 1024;
const MAX_BUFFER_BYTES = MAX_PAYLOAD_BYTES * 2;
const MAX_CONTROL_PAYLOAD_BYTES = 125;
const MAX_WRITABLE_BYTES = 256 * 1024;
const DEFAULT_HEARTBEAT_INTERVAL_MS = 30_000;
const DEFAULT_SOCKET_TIMEOUT_MS = 75_000;
const DEFAULT_JOIN_DEADLINE_MS = 15_000;
const DEFAULT_RATE_LIMIT_PER_SEC = 60;
const DEFAULT_RATE_BURST = 90;
const DEFAULT_BOOP_COOLDOWN_MS = 350;
const DEFAULT_ELIM_COOLDOWN_MS = 500;
const DEFAULT_MAX_BOOP_DISTANCE = 18;

const VALID_SKINS = new Set(['titanium', 'carbon', 'merry-gold', 'cyber-neon']);
const VALID_ARENAS = new Set(['neo-colosseum', 'ilios-well', 'lijiang-garden']);
const VALID_OPCODES = new Set([0x0, 0x1, 0x2, 0x8, 0x9, 0x0a]);

/** Encodes a UTF-8 string or Buffer into an unmasked RFC 6455 WebSocket frame */
export function encodeWsFrame(payload, opcode = 0x1) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  const len = data.length;
  let header;

  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, data]);
}

function encodeCloseFrame(code = 1000, reason = '') {
  const reasonBuf = Buffer.from(String(reason || ''), 'utf8').subarray(0, 123);
  const body = Buffer.allocUnsafe(2 + reasonBuf.length);
  body.writeUInt16BE(code, 0);
  reasonBuf.copy(body, 2);
  return encodeWsFrame(body, 0x8);
}

/**
 * Parses as many complete RFC 6455 client frames as possible from a rolling byte buffer.
 * Enforces RFC 6455 §5.1 (client masking), §5.2 (RSV=0, valid opcodes), §5.5 (control frames
 * unfragmented & <=125B), payload size caps, and slab-free trailing slices.
 */
export function decodeWsFrames(buffer) {
  const frames = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const firstByte = buffer[offset];
    const secondByte = buffer[offset + 1];
    const fin = (firstByte & 0x80) !== 0;
    const rsv = firstByte & 0x70;
    const opcode = firstByte & 0x0f;
    const masked = (secondByte & 0x80) !== 0;
    const rawLen = secondByte & 0x7f;

    if (rsv !== 0) {
      return { frames, remaining: Buffer.alloc(0), error: 'Non-zero RSV bits', closeCode: 1002 };
    }
    if (!VALID_OPCODES.has(opcode)) {
      return { frames, remaining: Buffer.alloc(0), error: 'Invalid opcode', closeCode: 1002 };
    }
    if (!masked) {
      return {
        frames,
        remaining: Buffer.alloc(0),
        error: 'Client frames must be masked',
        closeCode: 1002,
      };
    }

    const isControl = opcode >= 0x8;
    if (isControl) {
      if (!fin) {
        return {
          frames,
          remaining: Buffer.alloc(0),
          error: 'Fragmented control frame',
          closeCode: 1002,
        };
      }
      if (rawLen > MAX_CONTROL_PAYLOAD_BYTES) {
        return {
          frames,
          remaining: Buffer.alloc(0),
          error: 'Control frame payload too large',
          closeCode: 1002,
        };
      }
    }

    let payloadLen = rawLen;
    let headerLen = 2;

    if (payloadLen === 126) {
      if (offset + 4 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > buffer.length) break;
      const bigLen = buffer.readBigUInt64BE(offset + 2);
      if (bigLen > BigInt(MAX_PAYLOAD_BYTES)) {
        return { frames, remaining: Buffer.alloc(0), error: 'Payload too large', closeCode: 1009 };
      }
      payloadLen = Number(bigLen);
      headerLen = 10;
    }

    if (payloadLen > MAX_PAYLOAD_BYTES) {
      return { frames, remaining: Buffer.alloc(0), error: 'Payload too large', closeCode: 1009 };
    }

    const totalLen = headerLen + 4 + payloadLen;
    if (offset + totalLen > buffer.length) break;

    const maskKey = buffer.subarray(offset + headerLen, offset + headerLen + 4);
    const maskedPayload = buffer.subarray(offset + headerLen + 4, offset + totalLen);
    const unmasked = Buffer.allocUnsafe(payloadLen);
    for (let i = 0; i < payloadLen; i++) {
      unmasked[i] = maskedPayload[i] ^ maskKey[i & 3];
    }

    frames.push({ fin, opcode, payload: unmasked });
    offset += totalLen;
  }

  let remaining;
  if (offset === 0) {
    remaining = buffer;
  } else if (offset >= buffer.length) {
    remaining = Buffer.alloc(0);
  } else {
    // Copy trailing bytes into a fresh right-sized Buffer to avoid pinning large parent slabs
    remaining = Buffer.from(buffer.subarray(offset));
  }

  return {
    frames,
    remaining,
    error: null,
    closeCode: null,
  };
}

function isPrivateOrLocalHostname(rawHost) {
  const host = String(rawHost || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  if (!host) return false;

  if (
    host === 'localhost' ||
    host === '::1' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.lan') ||
    host.endsWith('.ts.net')
  ) {
    return true;
  }

  // Single-label LAN / Tailscale MagicDNS machine hostname (e.g. "gaming-pc")
  if (/^[a-z0-9-]+$/.test(host)) {
    return true;
  }

  // IPv4 private / loopback / link-local / Tailscale CGNAT (100.64.0.0/10)
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    const c = Number(ipv4[3]);
    const d = Number(ipv4[4]);
    if (a > 255 || b > 255 || c > 255 || d > 255) return false;
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 10) return true; // 10.0.0.0/8 RFC 1918
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC 1918
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC 1918
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 Tailscale CGNAT
    return false;
  }

  // IPv6 loopback / ULA (fc00::/7) / link-local (fe80::/10)
  if (host.includes(':')) {
    if (host === '::1') return true;
    if (/^fe[89ab][0-9a-f]:/.test(host)) return true;
    if (/^f[cd][0-9a-f]{2}:/.test(host)) return true;
    return false;
  }

  return false;
}

function extractHostHeaderHostname(hostHeader) {
  const raw = String(hostHeader || '').trim().toLowerCase();
  if (!raw) return '';
  if (raw.startsWith('[')) {
    const end = raw.indexOf(']');
    return end > 0 ? raw.slice(1, end) : '';
  }
  return raw.split(':')[0] || '';
}

/**
 * Validates WebSocket Upgrade Origin to block Cross-Site WebSocket Hijacking (CSWSH)
 * while permitting loopback, LAN (RFC 1918), Tailscale (100.64/10 & *.ts.net), same-host,
 * explicit allowlists, and non-browser clients without an Origin header.
 */
export function isAllowedOrigin(originHeader, hostHeader = '', extraAllowed = null) {
  if (originHeader === undefined || originHeader === null || originHeader === '') {
    return true;
  }
  const raw = String(originHeader).trim();
  if (raw === 'null') return false;

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  if (extraAllowed && extraAllowed.has(parsed.origin.toLowerCase())) {
    return true;
  }

  const originHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (isPrivateOrLocalHostname(originHost)) {
    return true;
  }

  const reqHost = extractHostHeaderHostname(hostHeader);
  if (reqHost && originHost === reqHost) {
    return true;
  }

  return false;
}

function sanitizeCallsign(raw, fallback) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .slice(0, 16);
  return cleaned || fallback;
}

function sanitizeRoomCode(raw) {
  const cleaned = String(raw || 'ARENA1')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 12);
  return cleaned || 'ARENA1';
}

function sanitizeSkin(raw, fallback = 'titanium') {
  return typeof raw === 'string' && VALID_SKINS.has(raw) ? raw : fallback;
}

function sanitizeArenaId(raw, fallback = 'neo-colosseum') {
  return typeof raw === 'string' && VALID_ARENAS.has(raw) ? raw : fallback;
}

function clampFinite(val, limit, fallback = 0) {
  return typeof val === 'number' && Number.isFinite(val)
    ? Math.max(-limit, Math.min(limit, val))
    : fallback;
}

function sanitizeVec3(raw, fallback = { x: 0, y: 1.25, z: 0 }, limit = 250) {
  if (!raw || typeof raw !== 'object') {
    return { x: fallback.x, y: fallback.y, z: fallback.z };
  }
  return {
    x: clampFinite(raw.x, limit, fallback.x),
    y: clampFinite(raw.y, limit, fallback.y),
    z: clampFinite(raw.z, limit, fallback.z),
  };
}

function sanitizeQuat(raw) {
  if (
    Array.isArray(raw) &&
    raw.length === 4 &&
    raw.every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    const len = Math.hypot(raw[0], raw[1], raw[2], raw[3]);
    if (len > 1e-6) {
      return [raw[0] / len, raw[1] / len, raw[2] / len, raw[3] / len];
    }
  }
  return [0, 0, 0, 1];
}

function sanitizeSpeed(raw) {
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(80, raw)) : 0;
}

/**
 * Creates the HAMMOND'S ARENA v4 LAN / Tailscale Multiplayer Party Relay Server.
 * Hardened RFC 6455 WebSocket implementation with fragmentation reassembly,
 * 30s Ping/Pong zombie reaper, CSWSH Origin validation, strict schema allowlists,
 * per-client rate limiting, and authoritative Boop validation.
 */
export function createPartyServer(options = {}) {
  const host = options.host ?? process.env.HOST ?? '0.0.0.0';
  const port = options.port ?? Number(process.env.PORT || 4176);
  const maxRooms = options.maxRooms ?? DEFAULT_MAX_ROOMS;
  const maxClients = options.maxClients ?? DEFAULT_MAX_CLIENTS;
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
  const socketTimeoutMs = options.socketTimeoutMs ?? DEFAULT_SOCKET_TIMEOUT_MS;
  const joinDeadlineMs = options.joinDeadlineMs ?? DEFAULT_JOIN_DEADLINE_MS;
  const rateLimitPerSec = options.rateLimitPerSec ?? DEFAULT_RATE_LIMIT_PER_SEC;
  const rateBurst = options.rateBurst ?? DEFAULT_RATE_BURST;
  const boopCooldownMs = options.boopCooldownMs ?? DEFAULT_BOOP_COOLDOWN_MS;
  const elimCooldownMs = options.elimCooldownMs ?? DEFAULT_ELIM_COOLDOWN_MS;
  const maxBoopDistance = options.maxBoopDistance ?? DEFAULT_MAX_BOOP_DISTANCE;

  const allowedOrigins = new Set();
  const envOrigins = process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : [];
  const optOrigins = Array.isArray(options.allowedOrigins) ? options.allowedOrigins : [];
  for (const o of [...envOrigins, ...optOrigins]) {
    const trimmed = String(o || '').trim().toLowerCase();
    if (trimmed) allowedOrigins.add(trimmed);
  }

  /** @type {Map<string, Set<object>>} */
  const rooms = new Map();
  /** @type {Set<object>} */
  const allClients = new Set();
  let nextClientNum = 1;

  function closeClient(client, code = 1000, reason = '') {
    if (!client.open) return;
    try {
      if (!client.socket.destroyed) {
        client.socket.end(encodeCloseFrame(code, reason));
      }
    } catch {
      // Ignore write-after-close race
    }
    client.cleanup();
  }

  function destroyClient(client) {
    client.cleanup();
    try {
      if (!client.socket.destroyed) {
        client.socket.destroy();
      }
    } catch {
      // Ignore already destroyed socket
    }
  }

  function safeWriteFrame(client, frame) {
    if (!client.open || client.socket.destroyed) return false;
    if (client.socket.writableLength > MAX_WRITABLE_BYTES) {
      destroyClient(client);
      return false;
    }
    try {
      client.socket.write(frame);
      return true;
    } catch {
      destroyClient(client);
      return false;
    }
  }

  function sendJson(client, obj) {
    if (!client.open || client.socket.destroyed) return;
    safeWriteFrame(client, encodeWsFrame(JSON.stringify(obj), 0x1));
  }

  function broadcastRoom(roomCode, obj, excludeId = null) {
    const members = rooms.get(roomCode);
    if (!members) return;
    const frame = encodeWsFrame(JSON.stringify(obj), 0x1);
    for (const peer of Array.from(members)) {
      if (excludeId && peer.id === excludeId) continue;
      if (!peer.open || peer.socket.destroyed) continue;
      safeWriteFrame(peer, frame);
    }
  }

  function summarizePlayer(client) {
    return {
      id: client.id,
      callsign: client.callsign,
      skin: client.skin,
      arenaId: client.arenaId,
      pos: client.lastState?.pos ?? { x: 0, y: 1.25, z: 21.5 },
      vel: client.lastState?.vel ?? { x: 0, y: 0, z: 0 },
      rollQuat: client.lastState?.rollQuat ?? [0, 0, 0, 1],
      fireball: Boolean(client.lastState?.fireball),
      grappleActive: Boolean(client.lastState?.grappleActive),
      grappleAnchor: client.lastState?.grappleAnchor ?? { x: 0, y: 0, z: 0 },
      shieldActive: Boolean(client.lastState?.shieldActive),
      speed: sanitizeSpeed(client.lastState?.speed),
    };
  }

  function leaveCurrentRoom(client) {
    if (!client.room) return;
    const roomCode = client.room;
    const members = rooms.get(roomCode);
    if (members) {
      members.delete(client);
      if (members.size === 0) {
        rooms.delete(roomCode);
      } else {
        broadcastRoom(roomCode, {
          type: 'player_left',
          id: client.id,
          callsign: client.callsign,
        });
      }
    }
    client.room = null;
  }

  function consumeRateToken(client) {
    const now = Date.now();
    const elapsedSec = Math.max(0, (now - client.rateLastRefill) / 1000);
    client.rateLastRefill = now;
    client.rateTokens = Math.min(rateBurst, client.rateTokens + elapsedSec * rateLimitPerSec);
    if (client.rateTokens < 1) {
      return false;
    }
    client.rateTokens -= 1;
    return true;
  }

  function handleMessage(client, msg) {
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;
    if (!consumeRateToken(client)) return;

    switch (msg.type) {
      case 'join': {
        const roomCode = sanitizeRoomCode(msg.room);
        leaveCurrentRoom(client);

        let members = rooms.get(roomCode);
        if (!members) {
          if (rooms.size >= maxRooms) {
            sendJson(client, {
              type: 'error',
              message: `Server room limit reached (${maxRooms} active rooms).`,
            });
            closeClient(client, 1008, 'Room limit reached');
            return;
          }
          members = new Set();
          rooms.set(roomCode, members);
        }

        if (members.size >= MAX_PLAYERS_PER_ROOM) {
          sendJson(client, {
            type: 'error',
            message: `Room ${roomCode} is full (${MAX_PLAYERS_PER_ROOM}/${MAX_PLAYERS_PER_ROOM} players).`,
          });
          closeClient(client, 1008, 'Room full');
          return;
        }

        client.room = roomCode;
        client.callsign = sanitizeCallsign(msg.callsign, `BALL-${client.num}`);
        client.skin = sanitizeSkin(msg.skin, 'titanium');
        client.arenaId = sanitizeArenaId(msg.arenaId, 'neo-colosseum');

        const existingPlayers = [];
        for (const peer of members) {
          existingPlayers.push(summarizePlayer(peer));
        }
        members.add(client);

        sendJson(client, {
          type: 'welcome',
          id: client.id,
          room: roomCode,
          callsign: client.callsign,
          maxPlayers: MAX_PLAYERS_PER_ROOM,
          players: existingPlayers,
        });

        broadcastRoom(
          roomCode,
          {
            type: 'player_joined',
            player: summarizePlayer(client),
          },
          client.id
        );
        break;
      }

      case 'state': {
        if (!client.room) return;
        client.skin = sanitizeSkin(msg.skin, client.skin);
        client.arenaId = sanitizeArenaId(msg.arenaId, client.arenaId);

        const prevPos = client.lastState?.pos ?? { x: 0, y: 1.25, z: 21.5 };
        const statePayload = {
          pos: sanitizeVec3(msg.pos, prevPos, 250),
          vel: sanitizeVec3(msg.vel, { x: 0, y: 0, z: 0 }, 120),
          rollQuat: sanitizeQuat(msg.rollQuat),
          fireball: Boolean(msg.fireball),
          grappleActive: Boolean(msg.grappleActive),
          grappleAnchor: sanitizeVec3(msg.grappleAnchor, { x: 0, y: 0, z: 0 }, 250),
          shieldActive: Boolean(msg.shieldActive),
          skin: client.skin,
          arenaId: client.arenaId,
          speed: sanitizeSpeed(msg.speed),
        };
        client.lastState = statePayload;

        broadcastRoom(
          client.room,
          {
            type: 'state',
            id: client.id,
            callsign: client.callsign,
            ...statePayload,
          },
          client.id
        );
        break;
      }

      case 'boop': {
        if (!client.room) return;
        const targetId = String(msg.targetId || '');
        const impulse = msg.impulse;
        if (
          !targetId ||
          targetId === client.id ||
          !impulse ||
          typeof impulse.x !== 'number' ||
          typeof impulse.y !== 'number' ||
          typeof impulse.z !== 'number'
        ) {
          return;
        }

        const members = rooms.get(client.room);
        if (!members) return;
        let target = null;
        for (const peer of members) {
          if (peer.id === targetId) {
            target = peer;
            break;
          }
        }
        if (!target || !target.open) return;

        // Enforce same-arena validation
        if (target.arenaId !== client.arenaId) return;

        // Enforce per-pair Boop cooldown
        const now = Date.now();
        const prevBoopAt = client.lastBoopByTarget.get(targetId) ?? 0;
        if (now - prevBoopAt < boopCooldownMs) return;

        // Distance sanity check when both peers have reported live state
        if (client.lastState?.pos && target.lastState?.pos) {
          const dx = client.lastState.pos.x - target.lastState.pos.x;
          const dy = client.lastState.pos.y - target.lastState.pos.y;
          const dz = client.lastState.pos.z - target.lastState.pos.z;
          if (Math.hypot(dx, dy, dz) > maxBoopDistance) {
            return;
          }
        }

        client.lastBoopByTarget.set(targetId, now);

        const safeImpulse = {
          x: clampFinite(impulse.x, 42, 0),
          y: clampFinite(impulse.y, 24, 0),
          z: clampFinite(impulse.z, 42, 0),
        };

        broadcastRoom(
          client.room,
          {
            type: 'boop',
            fromId: client.id,
            fromCallsign: client.callsign,
            targetId,
            arenaId: client.arenaId,
            impulse: safeImpulse,
            fireball: Boolean(msg.fireball),
            speed: Math.max(0, clampFinite(Number(msg.speed || 0), 60, 0)),
          },
          client.id
        );
        break;
      }

      case 'elim': {
        if (!client.room) return;
        const now = Date.now();
        if (now - client.lastElimAt < elimCooldownMs) return;
        client.lastElimAt = now;

        const killer = sanitizeCallsign(msg.killerName, 'PARTY BALL');
        // Prevent killfeed spoofing of other players' deaths: client reports its own elimination
        const victim = client.callsign;
        const via = msg.via === 'SLAM' || msg.via === 'FIREBALL' ? msg.via : 'VOID';
        broadcastRoom(client.room, {
          type: 'killfeed',
          killer,
          verb: via === 'VOID' ? 'BOOPED' : via === 'SLAM' ? 'SLAMMED' : 'RAMMED',
          victim,
          via,
          isEnvironmental: via === 'VOID',
        });
        break;
      }

      case 'ping': {
        const t = typeof msg.t === 'number' && Number.isFinite(msg.t) ? msg.t : Date.now();
        sendJson(client, { type: 'pong', t });
        break;
      }
    }
  }

  // Periodic server Ping/Pong heartbeat + zombie / backpressure / unjoined socket reaper
  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    const pingFrame = encodeWsFrame(Buffer.from('hb'), 0x9);
    for (const client of Array.from(allClients)) {
      if (!client.open || client.socket.destroyed) {
        client.cleanup();
        continue;
      }
      if (!client.room && now - client.connectedAt > joinDeadlineMs) {
        closeClient(client, 1008, 'Join timeout');
        continue;
      }
      if (client.socket.writableLength > MAX_WRITABLE_BYTES) {
        destroyClient(client);
        continue;
      }
      if (client.awaitingPong) {
        // Missed Pong from previous Ping -> reap zombie socket immediately
        destroyClient(client);
        continue;
      }
      client.awaitingPong = true;
      safeWriteFrame(client, pingFrame);
    }
  }, heartbeatIntervalMs);
  if (typeof heartbeatTimer.unref === 'function') {
    heartbeatTimer.unref();
  }

  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(
        JSON.stringify({
          ok: true,
          service: 'hammonds-arena-party',
          version: '4.0.0',
          rooms: rooms.size,
          clients: allClients.size,
          maxRooms,
          maxClients,
          maxPlayersPerRoom: MAX_PLAYERS_PER_ROOM,
        })
      );
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end("HAMMOND'S ARENA v4 Party Relay Server — connect via WebSocket (ws://host:4176)\n");
  });

  server.on('upgrade', (req, socket, head) => {
    // Attach error listener BEFORE any socket.write to prevent unhandled RST crashes
    const preHandshakeError = () => {
      try {
        socket.destroy();
      } catch {
        // ignore
      }
    };
    socket.on('error', preHandshakeError);

    if (allClients.size >= maxClients) {
      try {
        socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      } catch {
        // ignore
      }
      socket.destroy();
      return;
    }

    const key = req.headers['sec-websocket-key'];
    const upgrade = String(req.headers.upgrade || '').toLowerCase();
    const version = String(req.headers['sec-websocket-version'] || '').trim();

    if (version !== '13') {
      try {
        socket.write(
          'HTTP/1.1 426 Upgrade Required\r\nSec-WebSocket-Version: 13\r\nConnection: close\r\n\r\n'
        );
      } catch {
        // ignore
      }
      socket.destroy();
      return;
    }

    if (typeof key !== 'string' || key.trim().length < 16 || upgrade !== 'websocket') {
      try {
        socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      } catch {
        // ignore
      }
      socket.destroy();
      return;
    }

    if (!isAllowedOrigin(req.headers.origin, req.headers.host, allowedOrigins)) {
      try {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      } catch {
        // ignore
      }
      socket.destroy();
      return;
    }

    const acceptKey = crypto
      .createHash('sha1')
      .update(`${key.trim()}${WS_GUID}`)
      .digest('base64');

    try {
      socket.write(
        [
          'HTTP/1.1 101 Switching Protocols',
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Accept: ${acceptKey}`,
          '',
          '',
        ].join('\r\n')
      );
    } catch {
      socket.destroy();
      return;
    }

    socket.setNoDelay(true);
    socket.setKeepAlive(true, 15_000);
    socket.setTimeout(socketTimeoutMs);

    const num = nextClientNum++;
    const now = Date.now();
    const client = {
      id: `p_${num}_${crypto.randomBytes(3).toString('hex')}`,
      num,
      socket,
      open: true,
      room: null,
      callsign: `BALL-${num}`,
      skin: 'titanium',
      arenaId: 'neo-colosseum',
      lastState: null,
      buffer: Buffer.alloc(0),
      fragOpcode: null,
      fragChunks: [],
      fragBytes: 0,
      awaitingPong: false,
      lastPongAt: now,
      connectedAt: now,
      rateTokens: rateBurst,
      rateLastRefill: now,
      lastBoopByTarget: new Map(),
      lastElimAt: 0,
      cleanup: () => {},
    };

    const cleanup = () => {
      if (!client.open) return;
      client.open = false;
      client.buffer = Buffer.alloc(0);
      client.fragChunks = [];
      client.fragBytes = 0;
      client.fragOpcode = null;
      leaveCurrentRoom(client);
      allClients.delete(client);
    };
    client.cleanup = cleanup;
    allClients.add(client);

    socket.off('error', preHandshakeError);
    socket.on('error', () => destroyClient(client));
    socket.on('close', cleanup);
    socket.on('end', cleanup);
    socket.on('timeout', () => {
      closeClient(client, 1001, 'Socket idle timeout');
      try {
        socket.destroy();
      } catch {
        // ignore
      }
    });

    const dispatchTextPayload = (payloadBuf) => {
      try {
        const parsed = JSON.parse(payloadBuf.toString('utf8'));
        handleMessage(client, parsed);
      } catch {
        // Ignore malformed JSON text frames
      }
    };

    const processChunk = (chunk) => {
      if (!client.open || !chunk || chunk.length === 0) return;

      // Enforce per-socket incoming buffer cap BEFORE concatenating
      if (client.buffer.length + chunk.length > MAX_BUFFER_BYTES) {
        closeClient(client, 1009, 'Incoming buffer overflow');
        try {
          socket.destroy();
        } catch {
          // ignore
        }
        return;
      }

      client.buffer = client.buffer.length > 0 ? Buffer.concat([client.buffer, chunk]) : chunk;
      const { frames, remaining, error, closeCode } = decodeWsFrames(client.buffer);
      if (error) {
        closeClient(client, closeCode || 1002, error);
        try {
          socket.destroy();
        } catch {
          // ignore
        }
        return;
      }
      client.buffer = remaining;

      for (const frame of frames) {
        if (!client.open) return;

        // Control frames (allowed interleaved between fragmented frames per RFC 6455 §5.4)
        if (frame.opcode === 0x8) {
          closeClient(client, 1000, 'Normal closure');
          return;
        }
        if (frame.opcode === 0x9) {
          // Ping -> Pong (payload already bounded <= 125B by decodeWsFrames)
          client.awaitingPong = false;
          client.lastPongAt = Date.now();
          safeWriteFrame(client, encodeWsFrame(frame.payload, 0x0a));
          continue;
        }
        if (frame.opcode === 0x0a) {
          // Pong resets heartbeat liveness
          client.awaitingPong = false;
          client.lastPongAt = Date.now();
          continue;
        }

        // Fragmentation reassembly (RFC 6455 §5.4)
        if (frame.opcode === 0x0) {
          if (client.fragOpcode === null) {
            closeClient(client, 1002, 'Unexpected continuation frame');
            return;
          }
          if (client.fragBytes + frame.payload.length > MAX_PAYLOAD_BYTES) {
            closeClient(client, 1009, 'Fragmented message too large');
            return;
          }
          client.fragChunks.push(frame.payload);
          client.fragBytes += frame.payload.length;
          if (frame.fin) {
            const assembled = Buffer.concat(client.fragChunks, client.fragBytes);
            const msgOpcode = client.fragOpcode;
            client.fragOpcode = null;
            client.fragChunks = [];
            client.fragBytes = 0;
            if (msgOpcode === 0x1) {
              dispatchTextPayload(assembled);
            }
          }
          continue;
        }

        // Data frames (0x1 text or 0x2 binary)
        if (client.fragOpcode !== null) {
          closeClient(client, 1002, 'New data frame received before fragmented message finished');
          return;
        }
        if (!frame.fin) {
          client.fragOpcode = frame.opcode;
          client.fragChunks = [frame.payload];
          client.fragBytes = frame.payload.length;
          continue;
        }
        if (frame.opcode === 0x1) {
          dispatchTextPayload(frame.payload);
        }
      }
    };

    socket.on('data', processChunk);

    // Process any pipelined frame bytes delivered in the HTTP Upgrade `head` buffer!
    if (head && head.length > 0) {
      processChunk(Buffer.from(head));
    }
  });

  return {
    server,
    rooms,
    allClients,
    async listen() {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          resolve();
        });
      });
      const addr = server.address();
      return typeof addr === 'object' && addr ? addr : { address: host, port };
    },
    async close() {
      clearInterval(heartbeatTimer);
      for (const client of Array.from(allClients)) {
        destroyClient(client);
      }
      allClients.clear();
      rooms.clear();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

// Auto-start when run directly: `node party-server/server.mjs`
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const host = process.env.HOST || '0.0.0.0';
  const port = Number(process.env.PORT || 4176);
  const party = createPartyServer({ host, port });
  party
    .listen()
    .then((addr) => {
      console.log(
        `[HAMMOND'S ARENA Party Server v4] Listening on ws://${addr.address}:${addr.port} (local: ws://127.0.0.1:${addr.port})`
      );
      console.log(`Health check: http://127.0.0.1:${addr.port}/health`);
    })
    .catch((err) => {
      console.error("[HAMMOND'S ARENA Party Server] Failed to start:", err);
      process.exit(1);
    });
}
