import Peer from 'peerjs';
import teamsData from '../data/teams.json';
import presetsData from '../data/presets.json';

const ROOM_PREFIX = 'ragdoll-fc-sala-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(len = 5) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

export function extractRoomCode(raw = '') {
  const txt = String(raw || '').trim();
  const match = txt.match(/[?&]room=([A-Za-z0-9_-]+)/);
  const clean = (match ? match[1] : txt).replace(ROOM_PREFIX, '').toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return clean.slice(0, 12);
}

export const ROLE_LABELS = {
  center: { es: 'DC (Delantero)', en: 'ST (Striker)', shortEs: 'DC', shortEn: 'ST' },
  left: { es: 'EI (Extremo Izq)', en: 'LW (Left Wing)', shortEs: 'EI', shortEn: 'LW' },
  right: { es: 'ED (Extremo Der)', en: 'RW (Right Wing)', shortEs: 'ED', shortEn: 'RW' },
  cm_l: { es: 'MCI (Medio Izq)', en: 'LCM (Midfielder)', shortEs: 'MCI', shortEn: 'LCM' },
  cm_r: { es: 'MCD (Medio Der)', en: 'RCM (Midfielder)', shortEs: 'MCD', shortEn: 'RCM' },
  cb_l: { es: 'DFCI (Defensa Izq)', en: 'LCB (Center Back)', shortEs: 'DFI', shortEn: 'LCB' },
  cb_r: { es: 'DFCD (Defensa Der)', en: 'RCB (Center Back)', shortEs: 'DFD', shortEn: 'RCB' },
  cb: { es: 'DFC (Central)', en: 'CB (Center Back)', shortEs: 'DFC', shortEn: 'CB' },
  gk: { es: 'POR (Portero)', en: 'GK (Goalkeeper)', shortEs: 'POR', shortEn: 'GK' },
};

export function getFormationSlotsForMode(modeId = '8v8') {
  const modeObj = presetsData.modes.find((m) => m.id === modeId && !m.isPractice) || presetsData.modes[0];
  const perTeam = modeObj.perTeam || 8;
  const hasKeeper = modeObj.hasKeeper !== false;
  if (perTeam === 1) return ['center'];
  if (perTeam === 3) return ['center', 'left', ...(hasKeeper ? ['gk'] : [])];
  if (perTeam === 5) return ['center', 'left', 'right', 'cb', ...(hasKeeper ? ['gk'] : [])];
  return ['center', 'left', 'right', 'cm_l', 'cm_r', 'cb_l', 'cb_r', ...(hasKeeper ? ['gk'] : [])];
}

/**
 * Builds the complete Blue + Red lineup from Room members,
 * automatically filling every unclaimed formation slot with AI Bots!
 */
export function buildRoomLineup(modeId, members = []) {
  const roles = getFormationSlotsForMode(modeId);
  const lineup = { blue: [], red: [] };

  ['blue', 'red'].forEach((team) => {
    const tc = teamsData[team];
    roles.forEach((role, idx) => {
      const human = members.find((m) => m.team === team && m.slotRole === role);
      const isKeeper = role === 'gk';
      lineup[team].push({
        id: human ? `mp_${human.peerId}` : `${team}_${idx}`,
        peerId: human ? human.peerId : null,
        isHost: human ? !!human.isHost : false,
        name: human ? human.name : tc.botNames[idx % tc.botNames.length],
        role,
        isKeeper,
        isBot: !human,
        number: isKeeper ? 1 : [9, 11, 7, 8, 10, 4, 5][idx % 7],
        equipped: human?.equipped || null,
        skinTone: human?.skinTone || teamsData.skinTones[(idx + (team === 'red' ? 3 : 1)) % teamsData.skinTones.length],
        hairStyle: human?.hairStyle || presetsData.hairs[(idx * 2 + (team === 'red' ? 1 : 0)) % presetsData.hairs.length].id,
        hairColor: human?.hairColor || presetsData.hairColors[(idx + (team === 'red' ? 2 : 0)) % presetsData.hairColors.length],
      });
    });
  });

  return lineup;
}

const PEER_CONFIG = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:cloudflarestun.com:3478' },
    ],
  },
};

export class PeerRoomManager {
  constructor() {
    this.peer = null;
    this.role = null; // 'host' | 'client'
    this.roomCode = '';
    this.localPeerId = '';
    this.hostConn = null;
    this.clientConns = new Map(); // peerId -> DataConnection
    this.state = null;
    this.status = 'idle'; // idle | connecting | open | error
    this.error = '';

    this.onRoomState = null;
    this.onStatusChange = null;
    this.onMatchStart = null;
    this.onReturnRoom = null;
    this.onSnapshot = null;
    this.onGameEvent = null;
    this.onRemoteInput = null;
    this.onRemoteAction = null;
  }

  _emitStatus(status, error = '') {
    this.status = status;
    this.error = error;
    this.onStatusChange?.({ status, error, roomCode: this.roomCode, role: this.role });
  }

  _emitRoomState() {
    if (this.state) this.onRoomState?.(this.state);
  }

  createRoom(localPlayer, settings = {}) {
    this.disconnect();
    const code = generateRoomCode(5);
    this.role = 'host';
    this.roomCode = code;
    this._emitStatus('connecting', '');

    const peerId = `${ROOM_PREFIX}${code}`;
    const peer = new Peer(peerId, PEER_CONFIG);
    this.peer = peer;

    peer.on('open', (id) => {
      this.localPeerId = id;
      const modeId = settings.mode && settings.mode !== 'practice' ? settings.mode : '8v8';
      const slots = getFormationSlotsForMode(modeId);
      const initRole = slots.includes(localPlayer.slotRole) ? localPlayer.slotRole : slots[0];
      this.state = {
        roomCode: code,
        hostPeerId: id,
        status: 'waiting',
        settings: {
          mode: modeId,
          duration: settings.duration || 180,
          difficulty: settings.difficulty || 'normal',
        },
        members: [
          {
            peerId: id,
            name: localPlayer.name || 'HOST',
            team: localPlayer.team || 'red',
            slotRole: initRole,
            ready: true,
            isHost: true,
            equipped: localPlayer.equipped || {},
            hairStyle: localPlayer.hairStyle || 'spiky',
            hairColor: localPlayer.hairColor || '#5c3a21',
            skinTone: localPlayer.skinTone || '#f2c1a0',
          },
        ],
      };
      this._emitStatus('open', '');
      this._emitRoomState();
    });

    peer.on('connection', (conn) => {
      this._attachHostClientConn(conn);
    });

    peer.on('error', (err) => {
      const msg = err?.type === 'unavailable-id'
        ? 'Ese código de sala está ocupado. Intenta de nuevo.'
        : err?.message || 'Error de conexión P2P';
      this._emitStatus('error', msg);
    });
  }

  _findOpenSlot(team, preferredRole) {
    if (!this.state) return { team, slotRole: 'center' };
    const roles = getFormationSlotsForMode(this.state.settings.mode);
    const taken = new Set(
      this.state.members.filter((m) => m.team === team).map((m) => m.slotRole)
    );
    if (roles.includes(preferredRole) && !taken.has(preferredRole)) {
      return { team, slotRole: preferredRole };
    }
    for (const r of roles) {
      if (!taken.has(r)) return { team, slotRole: r };
    }
    const other = team === 'blue' ? 'red' : 'blue';
    const otherTaken = new Set(
      this.state.members.filter((m) => m.team === other).map((m) => m.slotRole)
    );
    for (const r of roles) {
      if (!otherTaken.has(r)) return { team: other, slotRole: r };
    }
    return { team, slotRole: roles[0] };
  }

  _attachHostClientConn(conn) {
    conn.on('open', () => {
      this.clientConns.set(conn.peer, conn);
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'inp') {
        this.onRemoteInput?.(conn.peer, msg);
        return;
      }
      if (msg.t === 'act') {
        this.onRemoteAction?.(conn.peer, msg);
        return;
      }
      if (msg.t === 'join' && this.state) {
        const p = msg.player || {};
        const assigned = this._findOpenSlot(p.team === 'blue' ? 'blue' : 'red', p.slotRole || 'center');
        const existingIdx = this.state.members.findIndex((m) => m.peerId === conn.peer);
        const memberObj = {
          peerId: conn.peer,
          name: (p.name || 'PLAYER').slice(0, 14),
          team: assigned.team,
          slotRole: assigned.slotRole,
          ready: false,
          isHost: false,
          equipped: p.equipped || {},
          hairStyle: p.hairStyle || 'spiky',
          hairColor: p.hairColor || '#5c3a21',
          skinTone: p.skinTone || '#f2c1a0',
        };
        if (existingIdx >= 0) this.state.members[existingIdx] = memberObj;
        else this.state.members.push(memberObj);
        this.broadcastRoomState();
        return;
      }
      if (msg.t === 'pick_slot' && this.state) {
        this._hostMoveMember(conn.peer, msg.team, msg.slotRole);
        return;
      }
      if (msg.t === 'toggle_ready' && this.state) {
        const mem = this.state.members.find((m) => m.peerId === conn.peer);
        if (mem) {
          mem.ready = !mem.ready;
          this.broadcastRoomState();
        }
      }
    });

    const cleanup = () => {
      this.clientConns.delete(conn.peer);
      if (this.state) {
        this.state.members = this.state.members.filter((m) => m.peerId !== conn.peer);
        this.broadcastRoomState();
      }
    };
    conn.on('close', cleanup);
    conn.on('error', cleanup);
  }

  _hostMoveMember(peerId, team, slotRole) {
    if (!this.state) return;
    const targetTeam = team === 'blue' ? 'blue' : 'red';
    const validRoles = getFormationSlotsForMode(this.state.settings.mode);
    if (!validRoles.includes(slotRole)) return;
    const occupied = this.state.members.some(
      (m) => m.peerId !== peerId && m.team === targetTeam && m.slotRole === slotRole
    );
    if (occupied) return;
    const mem = this.state.members.find((m) => m.peerId === peerId);
    if (!mem) return;
    mem.team = targetTeam;
    mem.slotRole = slotRole;
    this.broadcastRoomState();
  }

  joinRoom(rawCode, localPlayer) {
    const code = extractRoomCode(rawCode);
    if (!code || code.length < 3) {
      this._emitStatus('error', 'Ingresa un código de sala válido.');
      return;
    }
    this.disconnect();
    this.role = 'client';
    this.roomCode = code;
    this._emitStatus('connecting', '');

    const guestId = `${ROOM_PREFIX}p-${generateRoomCode(6)}-${Date.now().toString(36).slice(-4)}`;
    const peer = new Peer(guestId, PEER_CONFIG);
    this.peer = peer;

    peer.on('open', (id) => {
      this.localPeerId = id;
      const conn = peer.connect(`${ROOM_PREFIX}${code}`, { reliable: true });
      this.hostConn = conn;

      const timeout = setTimeout(() => {
        if (this.status === 'connecting') {
          this._emitStatus('error', 'No se encontró la sala o el Host no respondió.');
        }
      }, 10000);

      conn.on('open', () => {
        clearTimeout(timeout);
        this._emitStatus('open', '');
        conn.send({
          t: 'join',
          player: {
            name: localPlayer.name || 'PLAYER',
            team: localPlayer.team || 'blue',
            slotRole: localPlayer.slotRole || 'center',
            equipped: localPlayer.equipped || {},
            hairStyle: localPlayer.hairStyle || 'spiky',
            hairColor: localPlayer.hairColor || '#5c3a21',
            skinTone: localPlayer.skinTone || '#f2c1a0',
          },
        });
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'snap') {
          this.onSnapshot?.(msg);
          return;
        }
        if (msg.t === 'ev') {
          this.onGameEvent?.(msg);
          return;
        }
        if (msg.t === 'room_state') {
          this.state = msg.state;
          this._emitRoomState();
          return;
        }
        if (msg.t === 'start_match') {
          if (msg.state) this.state = msg.state;
          this.onMatchStart?.(msg.payload);
          return;
        }
        if (msg.t === 'return_room') {
          if (msg.state) this.state = msg.state;
          this._emitRoomState();
          this.onReturnRoom?.();
        }
      });

      conn.on('close', () => {
        clearTimeout(timeout);
        if (this.role === 'client') {
          this._emitStatus('error', 'El Host cerró la sala o se perdió la conexión.');
        }
      });

      conn.on('error', (err) => {
        clearTimeout(timeout);
        this._emitStatus('error', err?.message || 'Error conectando con la sala.');
      });
    });

    peer.on('error', (err) => {
      this._emitStatus('error', err?.message || 'No se pudo conectar al servidor PeerJS.');
    });
  }

  pickSlot(team, slotRole) {
    if (this.role === 'host') {
      this._hostMoveMember(this.localPeerId, team, slotRole);
    } else if (this.hostConn?.open) {
      this.hostConn.send({ t: 'pick_slot', team, slotRole });
    }
  }

  toggleReady() {
    if (this.role === 'host' && this.state) {
      const mem = this.state.members.find((m) => m.peerId === this.localPeerId);
      if (mem) {
        mem.ready = !mem.ready;
        this.broadcastRoomState();
      }
    } else if (this.hostConn?.open) {
      this.hostConn.send({ t: 'toggle_ready' });
    }
  }

  updateRoomSettings(partial) {
    if (this.role !== 'host' || !this.state) return;
    this.state.settings = { ...this.state.settings, ...partial };
    // Ensure all members remain on valid slots for the updated formation mode
    const validRoles = getFormationSlotsForMode(this.state.settings.mode);
    const rebuilt = [];
    for (const mem of this.state.members) {
      const takenSame = new Set(rebuilt.filter((m) => m.team === mem.team).map((m) => m.slotRole));
      if (validRoles.includes(mem.slotRole) && !takenSame.has(mem.slotRole)) {
        rebuilt.push(mem);
      } else {
        const free = validRoles.find((r) => !takenSame.has(r));
        if (free) {
          rebuilt.push({ ...mem, slotRole: free });
        } else {
          const other = mem.team === 'blue' ? 'red' : 'blue';
          const takenOther = new Set(rebuilt.filter((m) => m.team === other).map((m) => m.slotRole));
          const otherFree = validRoles.find((r) => !takenOther.has(r));
          if (otherFree) rebuilt.push({ ...mem, team: other, slotRole: otherFree });
        }
      }
    }
    this.state.members = rebuilt;
    this.broadcastRoomState();
  }

  broadcastRoomState() {
    if (this.role !== 'host' || !this.state) return;
    const pkt = { t: 'room_state', state: this.state };
    for (const conn of this.clientConns.values()) {
      if (conn.open) conn.send(pkt);
    }
    this._emitRoomState();
  }

  startMatch() {
    if (this.role !== 'host' || !this.state) return null;
    this.state.status = 'playing';
    const lineup = buildRoomLineup(this.state.settings.mode, this.state.members);
    const payload = {
      roomCode: this.state.roomCode,
      settings: { ...this.state.settings },
      lineup,
      members: this.state.members,
    };
    const pkt = { t: 'start_match', state: this.state, payload };
    for (const conn of this.clientConns.values()) {
      if (conn.open) conn.send(pkt);
    }
    this.onMatchStart?.(payload);
    return payload;
  }

  returnToRoom() {
    if (this.role === 'host' && this.state) {
      this.state.status = 'waiting';
      const pkt = { t: 'return_room', state: this.state };
      for (const conn of this.clientConns.values()) {
        if (conn.open) conn.send(pkt);
      }
      this._emitRoomState();
      this.onReturnRoom?.();
    }
  }

  sendInput(inputPacket) {
    if (this.role === 'client' && this.hostConn?.open) {
      this.hostConn.send({ t: 'inp', ...inputPacket });
    }
  }

  sendAction(action, data = {}) {
    if (this.role === 'client' && this.hostConn?.open) {
      this.hostConn.send({ t: 'act', a: action, d: data });
    }
  }

  broadcastSnapshot(snap) {
    if (this.role !== 'host') return;
    for (const conn of this.clientConns.values()) {
      if (conn.open) conn.send(snap);
    }
  }

  broadcastEvent(kind, data = {}) {
    if (this.role !== 'host') return;
    const pkt = { t: 'ev', k: kind, d: data };
    for (const conn of this.clientConns.values()) {
      if (conn.open) conn.send(pkt);
    }
  }

  disconnect() {
    for (const conn of this.clientConns.values()) {
      try { conn.close(); } catch {}
    }
    this.clientConns.clear();
    if (this.hostConn) {
      try { this.hostConn.close(); } catch {}
      this.hostConn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
    this.role = null;
    this.roomCode = '';
    this.localPeerId = '';
    this.state = null;
    this.status = 'idle';
    this.error = '';
  }
}
