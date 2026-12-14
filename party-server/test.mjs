import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import crypto from 'node:crypto';
import { createPartyServer, isAllowedOrigin } from './server.mjs';

/** Builds a raw RFC 6455 masked client frame with explicit fin/rsv/opcode control */
function makeClientFrame(payload, { fin = true, rsv = 0, opcode = 0x1, masked = true } = {}) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = (masked ? 0x80 : 0) | len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = (masked ? 0x80 : 0) | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = (masked ? 0x80 : 0) | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = (fin ? 0x80 : 0) | ((rsv & 0x07) << 4) | (opcode & 0x0f);

  if (!masked) {
    return Buffer.concat([header, data]);
  }
  const maskKey = crypto.randomBytes(4);
  const maskedData = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) {
    maskedData[i] = data[i] ^ maskKey[i & 3];
  }
  return Buffer.concat([header, maskKey, maskedData]);
}

/** Parses unmasked server frames from a raw TCP byte stream */
function parseServerFrames(buf) {
  const frames = [];
  let offset = 0;
  while (offset + 2 <= buf.length) {
    const fin = (buf[offset] & 0x80) !== 0;
    const opcode = buf[offset] & 0x0f;
    let len = buf[offset + 1] & 0x7f;
    let hLen = 2;
    if (len === 126) {
      if (offset + 4 > buf.length) break;
      len = buf.readUInt16BE(offset + 2);
      hLen = 4;
    } else if (len === 127) {
      if (offset + 10 > buf.length) break;
      len = Number(buf.readBigUInt64BE(offset + 2));
      hLen = 10;
    }
    if (offset + hLen + len > buf.length) break;
    frames.push({ fin, opcode, payload: buf.subarray(offset + hLen, offset + hLen + len) });
    offset += hLen + len;
  }
  return { frames, remaining: buf.subarray(offset) };
}

function rawUpgrade(port, { headers = {}, pipelinedBytes = Buffer.alloc(0) } = {}) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port }, () => {
      const key = crypto.randomBytes(16).toString('base64');
      const allHeaders = {
        Host: `127.0.0.1:${port}`,
        Upgrade: 'websocket',
        Connection: 'Upgrade',
        'Sec-WebSocket-Key': key,
        'Sec-WebSocket-Version': '13',
        ...headers,
      };
      const lines = ['GET / HTTP/1.1'];
      for (const [k, v] of Object.entries(allHeaders)) {
        if (v !== undefined && v !== null) lines.push(`${k}: ${v}`);
      }
      const reqBuf = Buffer.from(`${lines.join('\r\n')}\r\n\r\n`, 'utf8');
      socket.write(pipelinedBytes.length > 0 ? Buffer.concat([reqBuf, pipelinedBytes]) : reqBuf);
    });

    let acc = Buffer.alloc(0);
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error('Timed out waiting for HTTP upgrade response'));
    }, 3000);

    const onData = (chunk) => {
      acc = Buffer.concat([acc, chunk]);
      const idx = acc.indexOf('\r\n\r\n');
      if (idx !== -1) {
        clearTimeout(timer);
        socket.off('data', onData);
        const headStr = acc.subarray(0, idx).toString('utf8');
        const leftover = Buffer.from(acc.subarray(idx + 4));
        const statusLine = headStr.split('\r\n')[0] || '';
        resolve({ socket, statusLine, headersRaw: headStr, leftover });
      }
    };
    socket.on('data', onData);
    socket.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function waitRawFrame(socket, initialBuf, predicate, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    let acc = Buffer.from(initialBuf);
    const check = () => {
      const { frames, remaining } = parseServerFrames(acc);
      acc = Buffer.from(remaining);
      for (const f of frames) {
        if (predicate(f)) {
          cleanup();
          resolve({ frame: f, leftover: acc });
          return true;
        }
      }
      return false;
    };

    const onData = (chunk) => {
      acc = Buffer.concat([acc, chunk]);
      check();
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out waiting for raw WS frame'));
    }, timeoutMs);
    const cleanup = () => {
      clearTimeout(timer);
      socket.off('data', onData);
    };

    if (check()) return;
    socket.on('data', onData);
  });
}

function waitForMessage(ws, predicate, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.removeEventListener('message', onMsg);
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);

    const onMsg = (ev) => {
      let data;
      try {
        data = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (predicate(data)) {
        clearTimeout(timer);
        ws.removeEventListener('message', onMsg);
        resolve(data);
      }
    };
    ws.addEventListener('message', onMsg);
  });
}

function openClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const onOpen = () => {
      ws.removeEventListener('error', onErr);
      resolve(ws);
    };
    const onErr = (err) => {
      ws.removeEventListener('open', onOpen);
      reject(err);
    };
    ws.addEventListener('open', onOpen, { once: true });
    ws.addEventListener('error', onErr, { once: true });
  });
}

test('Party WebSocket server: 2 clients join room, exchange Ball positions, relay Boop knockback & killfeed', async () => {
  const party = createPartyServer({ host: '127.0.0.1', port: 0 });
  const addr = await party.listen();
  const baseHttp = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `ws://127.0.0.1:${addr.port}`;

  let wsA;
  let wsB;

  try {
    // 1. Verify /health HTTP endpoint
    const healthRes = await fetch(`${baseHttp}/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.service, 'hammonds-arena-party');

    // 2. Connect Client A & Client B and join the same room
    wsA = await openClient(wsUrl);
    const welcomeAPromise = waitForMessage(wsA, (m) => m.type === 'welcome');
    wsA.send(
      JSON.stringify({
        type: 'join',
        room: 'LANPARTY',
        callsign: 'HAMMOND-ALPHA',
        skin: 'titanium',
        arenaId: 'ilios-well',
      })
    );
    const welcomeA = await welcomeAPromise;
    assert.equal(welcomeA.room, 'LANPARTY');
    assert.equal(welcomeA.callsign, 'HAMMOND-ALPHA');
    assert.equal(welcomeA.players.length, 0);

    wsB = await openClient(wsUrl);
    const joinedOnAPromise = waitForMessage(wsA, (m) => m.type === 'player_joined');
    const welcomeBPromise = waitForMessage(wsB, (m) => m.type === 'welcome');
    wsB.send(
      JSON.stringify({
        type: 'join',
        room: 'lanparty', // case-insensitive room normalization!
        callsign: 'WRECKER-BETA',
        skin: 'cyber-neon',
        arenaId: 'ilios-well',
      })
    );
    const [welcomeB, joinedOnA] = await Promise.all([welcomeBPromise, joinedOnAPromise]);
    assert.equal(welcomeB.room, 'LANPARTY');
    assert.equal(welcomeB.players.length, 1);
    assert.equal(welcomeB.players[0].id, welcomeA.id);
    assert.equal(joinedOnA.player.id, welcomeB.id);
    assert.equal(joinedOnA.player.callsign, 'WRECKER-BETA');

    // 3. Exchange live Ball position, velocity, grapple tether & fireball state
    const stateOnBPromise = waitForMessage(
      wsB,
      (m) => m.type === 'state' && m.id === welcomeA.id
    );
    wsA.send(
      JSON.stringify({
        type: 'state',
        pos: { x: 4.5, y: 2.2, z: -8.75 },
        vel: { x: 18.2, y: 1.5, z: -12.4 },
        rollQuat: [0, 0.25, 0, 0.968],
        fireball: true,
        grappleActive: true,
        grappleAnchor: { x: 0, y: 14, z: 0 },
        shieldActive: true,
        skin: 'titanium',
        arenaId: 'ilios-well',
        speed: 22.1,
      })
    );
    const stateOnB = await stateOnBPromise;
    assert.equal(stateOnB.pos.x, 4.5);
    assert.equal(stateOnB.pos.z, -8.75);
    assert.equal(stateOnB.fireball, true);
    assert.equal(stateOnB.grappleActive, true);
    assert.equal(stateOnB.grappleAnchor.y, 14);
    assert.equal(stateOnB.arenaId, 'ilios-well');

    // 4. Relay Ball-vs-Ball Boop knockback impulse from Client A -> Client B
    const boopOnBPromise = waitForMessage(
      wsB,
      (m) => m.type === 'boop' && m.targetId === welcomeB.id
    );
    wsA.send(
      JSON.stringify({
        type: 'boop',
        targetId: welcomeB.id,
        impulse: { x: 24.5, y: 9.2, z: -16.0 },
        fireball: true,
        speed: 25.4,
      })
    );
    const boopOnB = await boopOnBPromise;
    assert.equal(boopOnB.fromId, welcomeA.id);
    assert.equal(boopOnB.fromCallsign, 'HAMMOND-ALPHA');
    assert.equal(boopOnB.impulse.x, 24.5);
    assert.equal(boopOnB.impulse.y, 9.2);
    assert.equal(boopOnB.impulse.z, -16.0);
    assert.equal(boopOnB.fireball, true);

    // 5. Broadcast live Party Killfeed elimination event
    const killfeedOnAPromise = waitForMessage(wsA, (m) => m.type === 'killfeed');
    const killfeedOnBPromise = waitForMessage(wsB, (m) => m.type === 'killfeed');
    wsB.send(
      JSON.stringify({
        type: 'elim',
        killerName: 'HAMMOND-ALPHA',
        victimName: 'WRECKER-BETA',
        via: 'VOID',
      })
    );
    const [kfA, kfB] = await Promise.all([killfeedOnAPromise, killfeedOnBPromise]);
    assert.equal(kfA.killer, 'HAMMOND-ALPHA');
    assert.equal(kfA.victim, 'WRECKER-BETA');
    assert.equal(kfA.via, 'VOID');
    assert.equal(kfA.isEnvironmental, true);
    assert.equal(kfB.victim, 'WRECKER-BETA');

    // 6. Disconnect Client B -> Client A receives player_left
    const leftPromise = waitForMessage(wsA, (m) => m.type === 'player_left');
    wsB.close();
    const leftMsg = await leftPromise;
    assert.equal(leftMsg.id, welcomeB.id);
  } finally {
    try {
      wsA?.close();
    } catch {
      // ignore
    }
    try {
      wsB?.close();
    } catch {
      // ignore
    }
    await party.close();
  }
});

test('RFC 6455 hardening: handles pipelined upgrade head buffer + fragmented frames with interleaved Ping', async () => {
  const party = createPartyServer({ host: '127.0.0.1', port: 0 });
  const addr = await party.listen();
  let rawSock;
  let wsObserver;

  try {
    // Connect an observer to verify our pipelined join + fragmented state arrive cleanly
    wsObserver = await openClient(`ws://127.0.0.1:${addr.port}`);
    const obsWelcomeP = waitForMessage(wsObserver, (m) => m.type === 'welcome');
    wsObserver.send(
      JSON.stringify({
        type: 'join',
        room: 'FRAGROOM',
        callsign: 'OBSERVER',
        skin: 'titanium',
        arenaId: 'ilios-well',
      })
    );
    await obsWelcomeP;

    const joinedP = waitForMessage(wsObserver, (m) => m.type === 'player_joined');

    // Pipeline the initial masked JOIN frame inside the HTTP Upgrade TCP segment (`head` buffer!)
    const joinFrame = makeClientFrame(
      JSON.stringify({
        type: 'join',
        room: 'FRAGROOM',
        callsign: 'PIPELINED-1',
        skin: 'merry-gold',
        arenaId: 'ilios-well',
      })
    );
    const upg = await rawUpgrade(addr.port, { pipelinedBytes: joinFrame });
    rawSock = upg.socket;
    assert.match(upg.statusLine, /101 Switching Protocols/);

    // Verify both the pipelined client received welcome AND observer saw player_joined
    const welcomeRes = await waitRawFrame(
      rawSock,
      upg.leftover,
      (f) => f.opcode === 0x1 && JSON.parse(f.payload.toString('utf8')).type === 'welcome'
    );
    const welcome = JSON.parse(welcomeRes.frame.payload.toString('utf8'));
    assert.equal(welcome.callsign, 'PIPELINED-1');
    const joined = await joinedP;
    assert.equal(joined.player.callsign, 'PIPELINED-1');

    // Send a 3-fragment RFC 6455 text message with an interleaved 0x9 Ping control frame!
    const fullState = JSON.stringify({
      type: 'state',
      pos: { x: 7.5, y: 1.5, z: -9.25 },
      vel: { x: 10, y: 0, z: -4 },
      rollQuat: [0, 0, 0, 1],
      fireball: true,
      grappleActive: false,
      grappleAnchor: { x: 0, y: 0, z: 0 },
      shieldActive: true,
      skin: 'merry-gold',
      arenaId: 'ilios-well',
      speed: 21.5,
    });
    const part1 = fullState.slice(0, 35);
    const part2 = fullState.slice(35, 95);
    const part3 = fullState.slice(95);

    const stateOnObsP = waitForMessage(
      wsObserver,
      (m) => m.type === 'state' && m.id === welcome.id
    );
    const pongP = waitRawFrame(rawSock, welcomeRes.leftover, (f) => f.opcode === 0x0a);

    rawSock.write(
      Buffer.concat([
        makeClientFrame(part1, { fin: false, opcode: 0x1 }),
        makeClientFrame('hi', { fin: true, opcode: 0x9 }), // interleaved Ping per RFC 6455 §5.4
        makeClientFrame(part2, { fin: false, opcode: 0x0 }),
        makeClientFrame(part3, { fin: true, opcode: 0x0 }),
      ])
    );

    const [pongRes, stateOnObs] = await Promise.all([pongP, stateOnObsP]);
    assert.equal(pongRes.frame.payload.toString('utf8'), 'hi');
    assert.equal(stateOnObs.pos.x, 7.5);
    assert.equal(stateOnObs.pos.z, -9.25);
    assert.equal(stateOnObs.fireball, true);
    assert.equal(stateOnObs.shieldActive, true);
  } finally {
    try {
      rawSock?.destroy();
    } catch {
      // ignore
    }
    try {
      wsObserver?.close();
    } catch {
      // ignore
    }
    await party.close();
  }
});

test('Schema allowlist & sanitization: blocks 62KB skin amplification bomb and malformed vectors/quats', async () => {
  const party = createPartyServer({ host: '127.0.0.1', port: 0 });
  const addr = await party.listen();
  const wsUrl = `ws://127.0.0.1:${addr.port}`;
  let wsAttacker;
  let wsVictim;

  try {
    wsVictim = await openClient(wsUrl);
    const vWelcome = waitForMessage(wsVictim, (m) => m.type === 'welcome');
    wsVictim.send(
      JSON.stringify({
        type: 'join',
        room: 'SECROOM',
        callsign: 'VICTIM',
        skin: 'titanium',
        arenaId: 'neo-colosseum',
      })
    );
    await vWelcome;

    wsAttacker = await openClient(wsUrl);
    const aJoinOnVictimP = waitForMessage(wsVictim, (m) => m.type === 'player_joined');
    const aWelcomeP = waitForMessage(wsAttacker, (m) => m.type === 'welcome');
    wsAttacker.send(
      JSON.stringify({
        type: 'join',
        room: 'SECROOM',
        callsign: 'ATTACKER',
        skin: 'A'.repeat(60000),
        arenaId: 'B'.repeat(2000),
      })
    );
    const [aWelcome, aJoinOnVictim] = await Promise.all([aWelcomeP, aJoinOnVictimP]);
    assert.equal(aJoinOnVictim.player.skin, 'titanium');
    assert.equal(aJoinOnVictim.player.arenaId, 'neo-colosseum');

    // Attempt state update with huge invalid skin/arena, non-finite pos, degenerate rollQuat
    const stateOnVictimP = waitForMessage(
      wsVictim,
      (m) => m.type === 'state' && m.id === aWelcome.id
    );
    wsAttacker.send(
      JSON.stringify({
        type: 'state',
        skin: 'Z'.repeat(55000),
        arenaId: 'invalid-map',
        pos: { x: 999999, y: null, z: -888888 },
        vel: { x: 9999, y: -9999, z: 'bad' },
        rollQuat: [0, 0, 0, 0],
        speed: 99999,
      })
    );
    const stateOnVictim = await stateOnVictimP;
    assert.equal(stateOnVictim.skin, 'titanium');
    assert.equal(stateOnVictim.arenaId, 'neo-colosseum');
    assert.equal(stateOnVictim.pos.x, 250);
    assert.equal(stateOnVictim.pos.z, -250);
    assert.equal(stateOnVictim.vel.x, 120);
    assert.equal(stateOnVictim.vel.y, -120);
    assert.equal(stateOnVictim.vel.z, 0);
    assert.deepEqual(stateOnVictim.rollQuat, [0, 0, 0, 1]);
    assert.equal(stateOnVictim.speed, 80);
  } finally {
    try {
      wsAttacker?.close();
    } catch {
      // ignore
    }
    try {
      wsVictim?.close();
    } catch {
      // ignore
    }
    await party.close();
  }
});

test('RFC 6455 protocol enforcement, CSWSH Origin validation, zombie reaper & Boop sanity guards', async () => {
  // 1. Unit check Origin helper (blocks public web CSWSH, permits loopback / LAN / Tailscale)
  assert.equal(isAllowedOrigin(undefined, '127.0.0.1:4176'), true);
  assert.equal(isAllowedOrigin('http://127.0.0.1:4174', '127.0.0.1:4176'), true);
  assert.equal(isAllowedOrigin('http://localhost:4174', '127.0.0.1:4176'), true);
  assert.equal(isAllowedOrigin('http://192.168.1.42:4174', '192.168.1.42:4176'), true);
  assert.equal(isAllowedOrigin('http://100.80.12.34:4174', '100.80.12.34:4176'), true);
  assert.equal(isAllowedOrigin('https://desktop.tail1234.ts.net', '100.80.12.34:4176'), true);
  assert.equal(isAllowedOrigin('https://evil.example.com', '127.0.0.1:4176'), false);
  assert.equal(isAllowedOrigin('http://8.8.8.8:4174', '127.0.0.1:4176'), false);
  assert.equal(isAllowedOrigin('null', '127.0.0.1:4176'), false);

  const party = createPartyServer({
    host: '127.0.0.1',
    port: 0,
    heartbeatIntervalMs: 70,
    boopCooldownMs: 350,
    maxRooms: 2,
  });
  const addr = await party.listen();

  let sockEvil;
  let sockBadVer;
  let sockUnmasked;
  let sockBigPing;
  let sockZombie;
  let wsA;
  let wsB;

  try {
    // 2. Rejects public CSWSH Origin with 403 Forbidden
    const evilRes = await rawUpgrade(addr.port, {
      headers: { Origin: 'https://evil.attacker.com' },
    });
    sockEvil = evilRes.socket;
    assert.match(evilRes.statusLine, /403 Forbidden/);

    // 3. Rejects missing/wrong Sec-WebSocket-Version with 426 Upgrade Required
    const badVerRes = await rawUpgrade(addr.port, {
      headers: { 'Sec-WebSocket-Version': '8' },
    });
    sockBadVer = badVerRes.socket;
    assert.match(badVerRes.statusLine, /426 Upgrade Required/);

    // 4. Rejects unmasked client frame with 1002 Protocol Error
    const unmaskedUpg = await rawUpgrade(addr.port);
    sockUnmasked = unmaskedUpg.socket;
    const unmaskedCloseP = waitRawFrame(sockUnmasked, unmaskedUpg.leftover, (f) => f.opcode === 0x8);
    sockUnmasked.write(makeClientFrame('{"type":"ping"}', { masked: false }));
    const unmaskedClose = await unmaskedCloseP;
    assert.equal(unmaskedClose.frame.payload.readUInt16BE(0), 1002);

    // 5. Rejects oversized >125B Ping control frame with 1002 Protocol Error
    const bigPingUpg = await rawUpgrade(addr.port);
    sockBigPing = bigPingUpg.socket;
    const bigPingCloseP = waitRawFrame(sockBigPing, bigPingUpg.leftover, (f) => f.opcode === 0x8);
    sockBigPing.write(makeClientFrame(Buffer.alloc(200, 0x41), { opcode: 0x9, masked: true }));
    const bigPingClose = await bigPingCloseP;
    assert.equal(bigPingClose.frame.payload.readUInt16BE(0), 1002);

    // 6. Server Ping/Pong zombie reaper evicts silent dead sockets from rooms automatically
    const zombieUpg = await rawUpgrade(addr.port);
    sockZombie = zombieUpg.socket;
    sockZombie.write(
      makeClientFrame(
        JSON.stringify({
          type: 'join',
          room: 'ZOMBIEROOM',
          callsign: 'ZOMBIE',
          skin: 'titanium',
          arenaId: 'neo-colosseum',
        })
      )
    );
    await waitRawFrame(
      sockZombie,
      zombieUpg.leftover,
      (f) => f.opcode === 0x1 && JSON.parse(f.payload.toString('utf8')).type === 'welcome'
    );
    assert.equal(party.rooms.get('ZOMBIEROOM')?.size, 1);

    // Do NOT reply to server Ping frames -> reaper should evict within ~250ms
    await new Promise((resolve) => setTimeout(resolve, 260));
    assert.equal(party.rooms.has('ZOMBIEROOM'), false);

    // 7. Server-side Boop validation: blocks cross-arena and out-of-range boops, allows valid in-range boops
    const wsUrl = `ws://127.0.0.1:${addr.port}`;
    wsA = await openClient(wsUrl);
    wsB = await openClient(wsUrl);
    const wAP = waitForMessage(wsA, (m) => m.type === 'welcome');
    wsA.send(
      JSON.stringify({
        type: 'join',
        room: 'BOOPGUARD',
        callsign: 'ALPHA',
        skin: 'titanium',
        arenaId: 'ilios-well',
      })
    );
    const wA = await wAP;

    const wBP = waitForMessage(wsB, (m) => m.type === 'welcome');
    wsB.send(
      JSON.stringify({
        type: 'join',
        room: 'BOOPGUARD',
        callsign: 'BETA',
        skin: 'carbon',
        arenaId: 'neo-colosseum', // different arena!
      })
    );
    const wB = await wBP;

    let boopsReceivedByB = 0;
    wsB.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.type === 'boop') boopsReceivedByB++;
    });

    // Cross-arena boop -> must be dropped!
    wsA.send(
      JSON.stringify({
        type: 'boop',
        targetId: wB.id,
        impulse: { x: 25, y: 8, z: 0 },
        fireball: true,
        speed: 25,
      })
    );

    // Move B to same arena ('ilios-well') but 60m away -> out-of-range boop must be dropped!
    wsA.send(
      JSON.stringify({
        type: 'state',
        pos: { x: 0, y: 1.05, z: 10 },
        vel: { x: 0, y: 0, z: 0 },
        rollQuat: [0, 0, 0, 1],
        arenaId: 'ilios-well',
        skin: 'titanium',
      })
    );
    wsB.send(
      JSON.stringify({
        type: 'state',
        pos: { x: 60, y: 1.05, z: 10 },
        vel: { x: 0, y: 0, z: 0 },
        rollQuat: [0, 0, 0, 1],
        arenaId: 'ilios-well',
        skin: 'carbon',
      })
    );
    await new Promise((r) => setTimeout(r, 40));

    wsA.send(
      JSON.stringify({
        type: 'boop',
        targetId: wB.id,
        impulse: { x: 25, y: 8, z: 0 },
        fireball: true,
        speed: 25,
      })
    );
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(boopsReceivedByB, 0);

    // Move B within 4m -> first boop accepted, immediate 2nd spam boop rejected by cooldown!
    wsB.send(
      JSON.stringify({
        type: 'state',
        pos: { x: 3.5, y: 1.05, z: 10 },
        vel: { x: 0, y: 0, z: 0 },
        rollQuat: [0, 0, 0, 1],
        arenaId: 'ilios-well',
        skin: 'carbon',
      })
    );
    await new Promise((r) => setTimeout(r, 40));

    const validBoopP = waitForMessage(wsB, (m) => m.type === 'boop');
    wsA.send(
      JSON.stringify({
        type: 'boop',
        targetId: wB.id,
        impulse: { x: 22, y: 9, z: 0 },
        fireball: true,
        speed: 24,
      })
    );
    // Immediate spam boop right after
    wsA.send(
      JSON.stringify({
        type: 'boop',
        targetId: wB.id,
        impulse: { x: 22, y: 9, z: 0 },
        fireball: true,
        speed: 24,
      })
    );
    await validBoopP;
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(boopsReceivedByB, 1);
  } finally {
    for (const s of [sockEvil, sockBadVer, sockUnmasked, sockBigPing, sockZombie]) {
      try {
        s?.destroy();
      } catch {
        // ignore
      }
    }
    try {
      wsA?.close();
    } catch {
      // ignore
    }
    try {
      wsB?.close();
    } catch {
      // ignore
    }
    await party.close();
  }
});
